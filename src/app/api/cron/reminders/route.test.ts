import { NextRequest } from 'next/server';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const sendDueDraftRemindersMock = vi.fn();
const queueDueTipRemindersMock = vi.fn();
const sendDueLineupRemindersMock = vi.fn();
const warnMock = vi.fn();

vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: (...args: unknown[]) => warnMock(...args), error: vi.fn() },
}));

vi.mock('@/server/draft/draftReminders', () => ({
  sendDueDraftReminders: (...args: unknown[]) => sendDueDraftRemindersMock(...args),
}));

vi.mock('@/server/tipping/tipReminders', () => ({
  queueDueTipReminders: () => queueDueTipRemindersMock(),
}));

vi.mock('@/server/leagues/lineupReminders', () => ({
  sendDueLineupReminders: (...args: unknown[]) => sendDueLineupRemindersMock(...args),
}));

const { GET, POST } = await import('./route');

const URL_BASE = 'http://localhost/api/cron/reminders';
const withSecret = (secret: string) =>
  new NextRequest(URL_BASE, { headers: { authorization: `Bearer ${secret}` } });

describe('GET /api/cron/reminders', () => {
  beforeEach(() => {
    sendDueDraftRemindersMock.mockReset();
    sendDueDraftRemindersMock.mockResolvedValue({ sent: [], failedLeagueIds: [] });
    queueDueTipRemindersMock.mockReset();
    queueDueTipRemindersMock.mockResolvedValue({ queued: 0 });
    sendDueLineupRemindersMock.mockReset();
    sendDueLineupRemindersMock.mockResolvedValue({ coachesDue: 0, failedLeagueIds: [] });
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('CRON_SECRET', 'cron-secret');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('rejects every request when CRON_SECRET is unset outside development', async () => {
    vi.stubEnv('CRON_SECRET', '');

    const response = await GET(new NextRequest(URL_BASE));

    expect(response.status).toBe(401);
    expect(sendDueDraftRemindersMock).not.toHaveBeenCalled();
  });

  it('rejects a missing secret', async () => {
    const response = await POST(new NextRequest(URL_BASE, { method: 'POST' }));

    expect(response.status).toBe(401);
    expect(sendDueDraftRemindersMock).not.toHaveBeenCalled();
  });

  it('rejects a wrong secret without logging the presented credential', async () => {
    const response = await GET(withSecret('cron-secre'));

    expect(response.status).toBe(401);
    expect(sendDueDraftRemindersMock).not.toHaveBeenCalled();
    expect(JSON.stringify(warnMock.mock.calls)).not.toContain('cron-secre');
  });

  it('sends due reminders with the correct bearer secret', async () => {
    const sent = [{ leagueId: 'league-1', draftId: 'draft-1', kind: 'DAY_BEFORE' }];
    sendDueDraftRemindersMock.mockResolvedValue({ sent, failedLeagueIds: [] });

    const response = await GET(withSecret('cron-secret'));

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toMatchObject({ ok: true, sent });
    expect(sendDueDraftRemindersMock).toHaveBeenCalledTimes(1);
  });

  it('answers 500 when a league failed, so the run is not recorded as a success', async () => {
    sendDueDraftRemindersMock.mockResolvedValue({ sent: [], failedLeagueIds: ['league-2'] });

    const response = await GET(withSecret('cron-secret'));

    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ ok: false, failedLeagueIds: ['league-2'] });
  });

  it('still sends draft reminders when tip reminders fail, and answers 500', async () => {
    const sent = [{ leagueId: 'league-1', draftId: 'draft-1', kind: 'DAY_BEFORE' }];
    sendDueDraftRemindersMock.mockResolvedValue({ sent, failedLeagueIds: [] });
    queueDueTipRemindersMock.mockRejectedValue(new Error('database down'));

    const response = await GET(withSecret('cron-secret'));

    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ ok: false, sent, tips: null });
  });

  it('still queues tip reminders when draft reminders fail', async () => {
    sendDueDraftRemindersMock.mockRejectedValue(new Error('database down'));

    expect((await GET(withSecret('cron-secret'))).status).toBe(500);
    expect(queueDueTipRemindersMock).toHaveBeenCalledTimes(1);
  });

  it('answers 500 when lineup reminders failed for a league', async () => {
    sendDueLineupRemindersMock.mockResolvedValue({ coachesDue: 0, failedLeagueIds: ['league-3'] });

    const response = await GET(withSecret('cron-secret'));

    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ lineups: { failedLeagueIds: ['league-3'] } });
  });
});
