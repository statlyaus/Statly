import { NextRequest } from 'next/server';
import { Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  makePick: vi.fn(),
  getAuthenticatedUserId: vi.fn(),
  isServerDevelopmentAuthEnabled: vi.fn(),
  wakeDraftWorker: vi.fn(),
}));

vi.mock('@/server/draft/services/DraftApplicationService', () => ({
  draftApplicationService: { makePick: mocks.makePick },
}));
vi.mock('@/server/draft/services/DraftRealtimePublisher', () => ({
  draftRealtimePublisher: { publishCommandResult: vi.fn().mockResolvedValue(undefined) },
}));
vi.mock('@/server/draft/draftWorkerSwitch', () => ({ wakeDraftWorker: mocks.wakeDraftWorker }));
vi.mock('@/server/players/playerIdentityService', () => ({
  resolveCanonicalPlayerId: vi.fn(async (id: string) => id),
}));
vi.mock('@/lib/serverAuth', () => ({ getAuthenticatedUserId: mocks.getAuthenticatedUserId }));
vi.mock('@/lib/devAuth', () => ({
  isServerDevelopmentAuthEnabled: mocks.isServerDevelopmentAuthEnabled,
}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { handlePickCommand } from '@/server/draft/api/handlePickCommand';
import { PickWindowClosedError } from '@/server/draft/domain/pickWindowClosed';
import { draftRealtimePublisher } from '@/server/draft/services/DraftRealtimePublisher';

function pickRequest(headers: Record<string, string> = {}) {
  return new NextRequest('http://localhost/api/drafts/draft-1/pick', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ playerId: 'player-1' }),
  });
}

function actorOfLastPick(): string | undefined {
  return mocks.makePick.mock.calls.at(-1)?.[0]?.actorUserId;
}

describe('handlePickCommand development identity', () => {
  beforeEach(() => {
    mocks.makePick.mockReset();
    mocks.makePick.mockResolvedValue({
      data: { eventPick: { id: 'pick-1' }, idempotent: false },
      currentPick: 2,
      isComplete: false,
    });
    mocks.wakeDraftWorker.mockReset();
    mocks.getAuthenticatedUserId.mockReset();
    mocks.isServerDevelopmentAuthEnabled.mockReset();
    mocks.isServerDevelopmentAuthEnabled.mockReturnValue(true);
  });

  it('picks as the authenticated user even when a development user header is sent', async () => {
    mocks.getAuthenticatedUserId.mockResolvedValue('signed-in-user');

    const response = await handlePickCommand(
      pickRequest({ 'x-dev-user-id': 'someone-else' }),
      Promise.resolve({ id: 'draft-1' })
    );

    expect(response.status).toBe(200);
    expect(actorOfLastPick()).toBe('signed-in-user');
  });

  it('uses the development user header only when nobody authenticated', async () => {
    mocks.getAuthenticatedUserId.mockResolvedValue(null);

    const response = await handlePickCommand(
      pickRequest({ 'x-dev-user-id': 'dev-user' }),
      Promise.resolve({ id: 'draft-1' })
    );

    expect(response.status).toBe(200);
    expect(actorOfLastPick()).toBe('dev-user');
  });

  it('ignores the development user header when development auth is off', async () => {
    mocks.isServerDevelopmentAuthEnabled.mockReturnValue(false);
    mocks.getAuthenticatedUserId.mockResolvedValue(null);

    const response = await handlePickCommand(
      pickRequest({ 'x-dev-user-id': 'dev-user' }),
      Promise.resolve({ id: 'draft-1' })
    );

    expect(response.status).toBe(401);
    expect(mocks.makePick).not.toHaveBeenCalled();
  });
});

describe('handlePickCommand request body', () => {
  it('answers 400, not 500, when the body is not JSON', async () => {
    mocks.makePick.mockReset();
    mocks.getAuthenticatedUserId.mockResolvedValue('signed-in-user');

    const response = await handlePickCommand(
      new NextRequest('http://localhost/api/drafts/draft-1/pick', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{not json',
      }),
      Promise.resolve({ id: 'draft-1' })
    );

    expect(response.status).toBe(400);
    expect(mocks.makePick).not.toHaveBeenCalled();
  });
});

describe('handlePickCommand expected pick', () => {
  beforeEach(() => {
    mocks.makePick.mockReset();
    mocks.getAuthenticatedUserId.mockResolvedValue('signed-in-user');
  });

  function bodyRequest(body: unknown) {
    return new NextRequest('http://localhost/api/drafts/draft-1/pick', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  it('forwards the pick number the client meant', async () => {
    mocks.makePick.mockResolvedValue({
      data: { eventPick: { id: 'pick-1' }, idempotent: false },
      currentPick: 8,
      isComplete: false,
    });

    const response = await handlePickCommand(
      bodyRequest({ playerId: 'player-1', expectedOverall: 7 }),
      Promise.resolve({ id: 'draft-1' })
    );

    expect(response.status).toBe(200);
    expect(mocks.makePick).toHaveBeenCalledWith(expect.objectContaining({ expectedOverall: 7 }));
  });

  it('refuses a pick number that is not a positive whole number', async () => {
    const response = await handlePickCommand(
      bodyRequest({ playerId: 'player-1', expectedOverall: 0 }),
      Promise.resolve({ id: 'draft-1' })
    );

    expect(response.status).toBe(400);
    expect(mocks.makePick).not.toHaveBeenCalled();
  });

  it('answers 409, not 500, when Serializable retries run out (P2034)', async () => {
    mocks.makePick.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError(
        'Transaction failed due to a write conflict or a deadlock. Please retry your transaction',
        { code: 'P2034', clientVersion: 'test' }
      )
    );

    const response = await handlePickCommand(
      bodyRequest({ playerId: 'player-1', expectedOverall: 7 }),
      Promise.resolve({ id: 'draft-1' })
    );

    expect(response.status).toBe(409);
    expect(JSON.stringify(await response.json())).toContain(
      'Draft state changed. Refresh and try again.'
    );
  });

  it('answers 409 when the database reports a serialization failure (40001)', async () => {
    mocks.makePick.mockRejectedValue(
      new Error('Error occurred during query execution: code: "40001", could not serialize access')
    );

    const response = await handlePickCommand(
      bodyRequest({ playerId: 'player-1' }),
      Promise.resolve({ id: 'draft-1' })
    );

    expect(response.status).toBe(409);
  });
  it('publishes the auto-pick and answers 409 when the pick window had closed', async () => {
    const autoPick = {
      draftId: 'draft-1',
      leagueId: 'league-1',
      isComplete: false,
      currentPick: 8,
      events: ['draft:auto-pick' as const],
      publishState: true,
      outboxEventIds: ['event-1'],
      data: { pick: { player: { id: 'queued-player' } } },
    };
    mocks.makePick.mockRejectedValue(new PickWindowClosedError(autoPick));

    const response = await handlePickCommand(
      bodyRequest({ playerId: 'player-1', expectedOverall: 7 }),
      Promise.resolve({ id: 'draft-1' })
    );

    expect(response.status).toBe(409);
    expect(JSON.stringify(await response.json())).toContain(
      'Your pick window closed and the pick was made for you.'
    );
    expect(draftRealtimePublisher.publishCommandResult).toHaveBeenCalledWith(autoPick);
    // No worker made the overdue pick, so one is started for the next.
    expect(mocks.wakeDraftWorker).toHaveBeenCalledExactlyOnceWith('draft-1');
  });

  describe('telling the room', () => {
    const publish = vi.mocked(draftRealtimePublisher.publishCommandResult);
    const pick = () => handlePickCommand(pickRequest(), Promise.resolve({ id: 'draft-1' }));

    beforeEach(() => {
      publish.mockClear();
      mocks.getAuthenticatedUserId.mockResolvedValue('signed-in-user');
      mocks.makePick.mockResolvedValue({
        data: { eventPick: { id: 'pick-1' }, idempotent: false },
        currentPick: 2,
        isComplete: false,
      });
    });

    it('answers only once the room has been told', async () => {
      let finishPublish = () => {};
      publish.mockReturnValueOnce(
        new Promise((resolve) => {
          finishPublish = () => resolve(null);
        })
      );
      const answered = vi.fn();
      const response = pick().then(answered);

      await vi.waitFor(() => expect(publish).toHaveBeenCalled());
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(answered).not.toHaveBeenCalled();

      finishPublish();
      await response;
      expect(answered).toHaveBeenCalled();
    });

    it('still answers with the saved pick when telling the room fails', async () => {
      publish.mockRejectedValueOnce(new Error('Redis is down'));
      expect((await pick()).status).toBe(200);
    });

    it('stops waiting for a room that cannot be told', async () => {
      vi.useFakeTimers();
      try {
        publish.mockReturnValueOnce(new Promise(() => {}));
        const response = pick();
        await vi.advanceTimersByTimeAsync(2_000);
        expect((await response).status).toBe(200);
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
