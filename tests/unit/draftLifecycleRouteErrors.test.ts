import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const service = vi.hoisted(() => ({
  startDraft: vi.fn(),
  pauseDraft: vi.fn(),
  resumeDraft: vi.fn(),
  autoPick: vi.fn(),
  undoLastPick: vi.fn(),
}));

vi.mock('@/server/draft/services/DraftApplicationService', () => ({
  draftApplicationService: service,
}));
vi.mock('@/server/draft/services/DraftRealtimePublisher', () => ({
  draftRealtimePublisher: { publishCommandResult: vi.fn(async () => undefined) },
}));
const wakeDraftWorker = vi.hoisted(() => vi.fn());
vi.mock('@/server/draft/draftWorkerSwitch', () => ({ wakeDraftWorker }));
vi.mock('@/server/players/playerIdentityService', () => ({
  resolveCanonicalPlayerId: vi.fn(),
}));
vi.mock('@/lib/serverAuth', () => ({ getAuthenticatedUserId: vi.fn(async () => 'commissioner') }));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { POST as autoPick } from '@/app/api/drafts/[id]/auto-pick/route';
import { POST as pause } from '@/app/api/drafts/[id]/pause/route';
import { POST as resume } from '@/app/api/drafts/[id]/resume/route';
import { POST as start } from '@/app/api/drafts/[id]/start/route';
import { POST as undoPick } from '@/app/api/drafts/[id]/undo-pick/route';

const routes = [
  ['start', start, service.startDraft],
  ['pause', pause, service.pauseDraft],
  ['resume', resume, service.resumeDraft],
  ['auto-pick', autoPick, service.autoPick],
  ['undo-pick', undoPick, service.undoLastPick],
] as const;

function command(name: string, body: unknown = { expectedSchedulingVersion: 7, overall: 3 }) {
  return new NextRequest(`http://localhost/api/drafts/draft-1/${name}`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

const params = { params: Promise.resolve({ id: 'draft-1' }) };

describe('pick room lifecycle route errors', () => {
  beforeEach(() => {
    for (const [, , handler] of routes) handler.mockReset();
    wakeDraftWorker.mockReset();
  });

  // The worker is off between drafts, so a draft that goes live by hand has to start it.
  it.each([
    ['start', start, service.startDraft],
    ['resume', resume, service.resumeDraft],
  ] as const)(
    '%s wakes the draft worker, but only once it has worked',
    async (name, post, handler) => {
      handler.mockRejectedValueOnce(new Error('conflict:Draft state changed'));
      await post(command(name), params);
      expect(wakeDraftWorker).not.toHaveBeenCalled();

      handler.mockResolvedValueOnce({
        draftId: 'draft-1',
        currentPick: 1,
        data: { status: 'LIVE' },
      });
      const response = await post(command(name), params);
      expect(response.status).toBe(200);
      expect(wakeDraftWorker).toHaveBeenCalledExactlyOnceWith('draft-1');
    }
  );

  it.each(routes)(
    '%s keeps a refusal detail that contains a colon',
    async (name, post, handler) => {
      handler.mockRejectedValue(new Error('conflict:Draft state changed: reload the room'));

      const response = await post(command(name), { params: Promise.resolve({ id: 'draft-1' }) });
      const body = await response.json();

      expect(response.status).toBe(409);
      expect(body.error.message).toBe('Draft state changed: reload the room');
    }
  );

  it.each(routes)(
    "%s passes the server's forbidden reason through",
    async (name, post, handler) => {
      handler.mockRejectedValue(
        new Error('forbidden:Commissioner access required to pause drafts')
      );

      const response = await post(command(name), { params: Promise.resolve({ id: 'draft-1' }) });
      const body = await response.json();

      expect(response.status).toBe(403);
      expect(body.error.message).toBe('Commissioner access required to pause drafts');
    }
  );

  it.each([
    ['wakes the draft worker for the next pick', false, 1],
    ['leaves the draft worker off after the last pick', true, 0],
  ])('auto-pick %s', async (_name, isComplete, wakes) => {
    service.autoPick.mockResolvedValue({
      data: { pick: { id: 'pick-3' } },
      currentPick: 4,
      isComplete,
    });

    await autoPick(command('auto-pick'), params);

    expect(wakeDraftWorker).toHaveBeenCalledTimes(wakes);
  });

  it('auto-pick acts only on the expired pick the caller saw', async () => {
    service.autoPick.mockResolvedValue({
      data: { pick: { id: 'pick-3' } },
      currentPick: 4,
      isComplete: false,
    });

    const response = await autoPick(command('auto-pick'), params);

    expect(response.status).toBe(200);
    expect(service.autoPick).toHaveBeenCalledWith({
      draftId: 'draft-1',
      actorUserId: 'commissioner',
      expectedSchedulingVersion: 7,
      requireExpired: true,
    });
  });

  it.each([{}, { expectedSchedulingVersion: '7' }, null])(
    'auto-pick refuses a body without the scheduling version (%j)',
    async (body) => {
      const response = await autoPick(command('auto-pick', body), params);

      expect(response.status).toBe(400);
      expect(service.autoPick).not.toHaveBeenCalled();
    }
  );
});
