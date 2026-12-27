import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { beforeEach, describe, expect, it, vi } from 'vitest';

const captureCheckInMock = vi.fn((..._args: unknown[]) => 'check-in-1');
const flushMock = vi.fn((..._args: unknown[]) => Promise.resolve(true));
vi.mock('@sentry/nextjs', () => ({
  captureCheckIn: (...args: unknown[]) => captureCheckInMock(...args),
  flush: (...args: unknown[]) => flushMock(...args),
}));

const { CRON_MONITORS, monitorCronRun } = await import('./cronMonitors');

function statuses(): string[] {
  return captureCheckInMock.mock.calls.map((call) => (call[0] as { status: string }).status);
}

describe('monitorCronRun', () => {
  beforeEach(() => {
    captureCheckInMock.mockClear();
    flushMock.mockClear();
  });

  it('checks in in_progress then ok, with the monitor schedule, for a successful run', async () => {
    const response = await monitorCronRun('cron-waivers', () =>
      Promise.resolve(new Response('{}'))
    );

    expect(response.status).toBe(200);
    expect(statuses()).toEqual(['in_progress', 'ok']);
    expect(captureCheckInMock.mock.calls[0]).toEqual([
      { monitorSlug: 'cron-waivers', status: 'in_progress' },
      expect.objectContaining({
        schedule: { type: 'crontab', value: '0 * * * *' },
        checkinMargin: expect.any(Number),
        maxRuntime: expect.any(Number),
        timezone: 'UTC',
      }),
    ]);
    expect(captureCheckInMock.mock.calls[1]?.[0]).toEqual(
      expect.objectContaining({
        checkInId: 'check-in-1',
        monitorSlug: 'cron-waivers',
        status: 'ok',
        duration: expect.any(Number),
      })
    );
    expect(flushMock).toHaveBeenCalled();
  });

  it('checks in error when the route answers 500', async () => {
    const response = await monitorCronRun('cron-scoring', () =>
      Promise.resolve(new Response('{}', { status: 500 }))
    );

    expect(response.status).toBe(500);
    expect(statuses()).toEqual(['in_progress', 'error']);
  });

  it('checks in error when a run is rejected with 422', async () => {
    await monitorCronRun('cron-scoring', () =>
      Promise.resolve(new Response('{}', { status: 422 }))
    );

    expect(statuses()).toEqual(['in_progress', 'error']);
  });

  it('checks in error and rethrows when the run throws', async () => {
    await expect(
      monitorCronRun('cron-waivers', () => Promise.reject(new Error('database down')))
    ).rejects.toThrow('database down');

    expect(statuses()).toEqual(['in_progress', 'error']);
    expect(flushMock).toHaveBeenCalled();
  });

  it('still returns the response when Sentry flushing fails', async () => {
    flushMock.mockRejectedValueOnce(new Error('network'));

    const response = await monitorCronRun('cron-waivers', () =>
      Promise.resolve(new Response('{}'))
    );

    expect(response.status).toBe(200);
  });

  it('skips Sentry check-ins when SENTRY_CRON_MONITORS_DISABLED is true', async () => {
    vi.stubEnv('SENTRY_CRON_MONITORS_DISABLED', 'true');
    try {
      const response = await monitorCronRun('cron-waivers', () =>
        Promise.resolve(new Response('{}'))
      );
      expect(response.status).toBe(200);
      expect(captureCheckInMock).not.toHaveBeenCalled();
      expect(flushMock).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe('CRON_MONITORS', () => {
  // Keeps each Sentry monitor schedule aligned with its live Google Cloud Scheduler job in
  // infrastructure/fantasy-production/scheduler.tf.
  const schedulerSource = readFileSync(
    join(process.cwd(), 'infrastructure', 'fantasy-production', 'scheduler.tf'),
    'utf8'
  );

  it.each(Object.entries(CRON_MONITORS))(
    '%s matches its Cloud Scheduler schedule',
    (slug, monitor) => {
      const jobKey = slug.replace(/^cron-/, '').replaceAll('-', '_');
      const jobBlock = new RegExp(`${jobKey}\\s*=\\s*\\{([^{}]*)\\}`).exec(schedulerSource)?.[1];
      expect(jobBlock, `scheduler.tf local.cron_jobs.${jobKey}`).toBeDefined();
      expect(jobBlock).toContain(`schedule    = "${monitor.schedule.value}"`);
      expect(jobBlock).toContain(`time_zone   = "${monitor.timezone}"`);
    }
  );
});
