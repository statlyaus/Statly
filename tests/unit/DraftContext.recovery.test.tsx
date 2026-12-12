import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { fetchApi, socketState } = vi.hoisted(() => ({
  fetchApi: vi.fn(),
  socketState: { current: null as any },
}));

vi.mock('@/contexts/SocketContext', () => ({
  useSocket: () => socketState.current,
  useSocketReconnectExhausted: () => false,
}));

vi.mock('@/lib/api', () => ({ fetchApi }));

import { DraftProvider, useDraft } from '@/contexts/DraftContext';

const PICK = {
  id: 'pick-1',
  overall: 1,
  round: 1,
  slot: 1,
  player: { id: 'player-1', name: 'First Player', position: 'MID', club: 'Sydney' },
  member: { id: 'member-1', userId: 'user-1', displayName: 'Tester' },
  auto: false,
  madeAt: '2026-06-07T00:00:00.000Z',
};

const PARTICIPANT = {
  id: 'member-1',
  memberId: 'member-1',
  userId: 'user-1',
  displayName: 'Tester',
  slot: 1,
  queue: [],
};

const INITIAL_SNAPSHOT = {
  draft: {
    id: 'draft-1',
    name: 'Live Draft',
    leagueId: 'league-1',
    status: 'LIVE',
    currentPick: 1,
    totalPicks: 4,
    round: 1,
    direction: 'FORWARD',
    schedulingVersion: 3,
  } as any,
  participants: [PARTICIPANT] as any,
  availablePlayers: [
    {
      id: 'player-1',
      name: 'First Player',
      position: 'MID',
      club: 'Sydney',
      isAvailable: true,
      // A scored player skips the catalogue hydrate, which would replace this pool.
      statlyZScore: 0,
    },
  ],
  picks: [],
  ts: 1,
};

/** The draft read (GET /drafts/:id). It has no picks key, like the real route. */
function draftRead(currentPick: number, schedulingVersion: number) {
  return {
    success: true,
    data: {
      id: 'draft-1',
      name: 'Live Draft',
      leagueId: 'league-1',
      status: 'LIVE',
      currentPick,
      totalPicks: 4,
      round: 1,
      direction: 'FORWARD',
      schedulingVersion,
      participants: [PARTICIPANT],
    },
  };
}

const EMPTY_PRIVATE_READ = {
  success: true,
  data: { players: [], pagination: { hasMore: false }, queue: [], watchlist: [] },
};

function makeV2Acknowledgement(
  generation: number,
  {
    revision = 2,
    serverNow = '2026-06-07T00:00:00.000Z',
    currentPick = 1,
    picks = [] as Array<typeof PICK>,
  } = {}
) {
  const deadlineAt = new Date(Date.parse(serverNow) + 120_000).toISOString();
  return {
    ok: true,
    draftId: 'draft-1',
    leagueId: 'league-1',
    protocol: 2,
    generation,
    snapshot: {
      schemaVersion: 2,
      draftId: 'draft-1',
      leagueId: 'league-1',
      revision,
      throughSequence: 0,
      serverNow,
      state: {
        name: 'Realtime Draft',
        status: 'LIVE',
        currentPick,
        totalPicks: 4,
        round: 1,
        direction: 'FORWARD',
        clock: {
          status: 'LIVE',
          revision,
          durationSeconds: 120,
          serverNow,
          startedAt: serverNow,
          deadlineAt,
        },
        onClockMemberId: currentPick === 1 ? 'member-1' : null,
        participants: [{ id: 'member-1', userId: 'user-1', displayName: 'Tester', draftOrder: 1 }],
        picks,
      },
    },
    replay: { afterSequence: 0, throughSequence: 0, events: [] },
  };
}

function makeSocket(
  acknowledge: (data: any, joinCount: number) => unknown = (data) =>
    makeV2Acknowledgement(data.generation)
) {
  const handlers = new Map<string, (...args: any[]) => void>();
  let joinCount = 0;
  const emit = vi.fn((event: string, data?: any, ack?: (value: unknown) => void) => {
    if (event !== 'draft:join:v2' || !ack) return;
    joinCount += 1;
    ack(acknowledge(data, joinCount));
  });
  const socket = {
    connected: true,
    emit,
    on: vi.fn((event: string, handler: (...args: any[]) => void) => handlers.set(event, handler)),
    off: vi.fn(),
    io: { on: vi.fn(), off: vi.fn() },
  };
  return { socket, handlers, emit, joins: () => joinCount };
}

function Probe() {
  const draft = useDraft();
  return (
    <div>
      <div data-testid="draft-name">{draft.draft?.name ?? 'missing'}</div>
      <div data-testid="current-pick">{draft.draft?.currentPick ?? 'missing'}</div>
      <div data-testid="pick-order">{draft.picks.map((pick) => pick.id).join(',')}</div>
      <div data-testid="player-count">{draft.availablePlayers.length}</div>
      <div data-testid="draft-error">{draft.error ?? 'none'}</div>
      <div data-testid="needs-resync">{String(Boolean(draft.connection.needsResync))}</div>
      <div data-testid="pick-feedback">
        {draft.pickFeedback
          ? `${draft.pickFeedback.status}:${draft.pickFeedback.message ?? ''}`
          : 'none'}
      </div>
      <div data-testid="pick-recovery">{draft.pickFeedback?.recovery ?? 'none'}</div>
      <button type="button" onClick={() => void draft.makePick('player-1')}>
        Pick player 1
      </button>
    </div>
  );
}

function renderRoom(initialSnapshot: typeof INITIAL_SNAPSHOT | null = INITIAL_SNAPSHOT) {
  return render(
    <DraftProvider draftId="draft-1" userId="user-1" initialSnapshot={initialSnapshot}>
      <Probe />
    </DraftProvider>
  );
}

const pickPosts = () =>
  fetchApi.mock.calls.filter(
    ([endpoint, init]) => endpoint === 'drafts/draft-1/picks' && init?.method === 'POST'
  );

const draftReads = () =>
  fetchApi.mock.calls.filter(([endpoint, init]) => endpoint === 'drafts/draft-1' && !init?.method);

describe('DraftProvider recovery', () => {
  beforeEach(() => {
    fetchApi.mockReset();
    socketState.current = null;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('resyncs silently after a sequence gap and retries a failed read until the board is whole', async () => {
    const { socket, handlers } = makeSocket((data) => ({
      ok: true,
      draftId: data.draftId,
      protocol: 1,
    }));
    socketState.current = socket;
    let draftReadAttempts = 0;
    fetchApi.mockImplementation(async (endpoint: string) => {
      if (endpoint === 'drafts/draft-1') {
        draftReadAttempts += 1;
        if (draftReadAttempts === 1) {
          throw Object.assign(new Error('Service unavailable'), { status: 503 });
        }
        return draftRead(2, 9);
      }
      if (endpoint.startsWith('drafts/draft-1/picks')) {
        return { success: true, data: { picks: [PICK], pagination: { hasMore: false } } };
      }
      return EMPTY_PRIVATE_READ;
    });

    renderRoom();

    // A v1 delta that skips revisions opens a gap.
    act(() => {
      handlers.get('draft:delta')?.({
        type: 'STATE_PATCH',
        payload: { draft: { status: 'LIVE' }, liveState: {} },
        revision: 9,
      });
    });
    await waitFor(() => expect(screen.getByTestId('needs-resync')).toHaveTextContent('true'));

    await waitFor(() => expect(draftReadAttempts).toBe(1));
    // The failed read leaves the live room up rather than a full-screen error.
    expect(screen.getByTestId('draft-error')).toHaveTextContent('none');
    expect(screen.getByTestId('draft-name')).toHaveTextContent('Live Draft');

    await waitFor(
      () => {
        expect(screen.getByTestId('needs-resync')).toHaveTextContent('false');
        expect(screen.getByTestId('pick-order')).toHaveTextContent('pick-1');
        expect(screen.getByTestId('current-pick')).toHaveTextContent('2');
      },
      { timeout: 4000 }
    );
    expect(screen.getByTestId('draft-error')).toHaveTextContent('none');
  }, 10_000);

  it('keeps a confirmed pick on the board when the v2 socket is down and the server clock is ahead', async () => {
    // The server stamps events ahead of this device's clock, so a locally stamped delta is "older".
    const { socket, handlers } = makeSocket((data) =>
      makeV2Acknowledgement(data.generation, { serverNow: '2030-01-01T00:00:00.000Z' })
    );
    socketState.current = socket;
    fetchApi.mockImplementation(async (endpoint: string, init?: { method?: string }) => {
      if (endpoint === 'drafts/draft-1/picks' && init?.method === 'POST') {
        return { success: true, data: { currentPick: 2, isComplete: false, pick: PICK } };
      }
      if (endpoint === 'drafts/draft-1') return draftRead(2, 3);
      return EMPTY_PRIVATE_READ;
    });

    renderRoom();
    await waitFor(() =>
      expect(screen.getByTestId('draft-name')).toHaveTextContent('Realtime Draft')
    );

    act(() => handlers.get('disconnect')?.());
    fireEvent.click(screen.getByRole('button', { name: 'Pick player 1' }));

    await waitFor(() => {
      expect(screen.getByTestId('pick-order')).toHaveTextContent('pick-1');
      expect(screen.getByTestId('player-count')).toHaveTextContent('0');
      expect(screen.getByTestId('pick-feedback')).toHaveTextContent('none');
    });
    // A silent read-back moves the turn on even though the local delta was too old to apply.
    await waitFor(() => expect(screen.getByTestId('current-pick')).toHaveTextContent('2'));
    expect(draftReads().length).toBeGreaterThan(0);
  });

  it('times out a hung pick request, offers a refresh and reads the room back', async () => {
    const controller = new AbortController();
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(controller.signal);
    fetchApi.mockImplementation(
      (endpoint: string, init?: { method?: string; signal?: AbortSignal }) => {
        if (endpoint === 'drafts/draft-1/picks' && init?.method === 'POST') {
          return new Promise((_resolve, reject) => {
            init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
          });
        }
        if (endpoint === 'drafts/draft-1') return Promise.resolve(draftRead(1, 3));
        return Promise.resolve(EMPTY_PRIVATE_READ);
      }
    );

    renderRoom();
    fireEvent.click(screen.getByRole('button', { name: 'Pick player 1' }));

    expect(timeoutSpy).toHaveBeenCalledWith(10_000);
    expect(screen.getByTestId('pick-feedback')).toHaveTextContent('submitting:');

    act(() => controller.abort(new DOMException('The operation timed out.', 'TimeoutError')));

    await waitFor(() => expect(screen.getByTestId('pick-recovery')).toHaveTextContent('refresh'));
    await waitFor(() => expect(draftReads().length).toBe(1));
    expect(screen.getByTestId('draft-error')).toHaveTextContent('none');
  });

  it('does not let an earlier pick confirm timer wipe a later failure banner', async () => {
    const { socket } = makeSocket();
    socketState.current = socket;
    let pickPosts = 0;
    fetchApi.mockImplementation(async (endpoint: string, init?: { method?: string }) => {
      if (endpoint === 'drafts/draft-1/picks' && init?.method === 'POST') {
        pickPosts += 1;
        if (pickPosts === 1) return { success: true, data: { currentPick: 2, pick: PICK } };
        throw Object.assign(new Error('Conflict'), { status: 409 });
      }
      return EMPTY_PRIVATE_READ;
    });

    renderRoom();
    await waitFor(() =>
      expect(screen.getByTestId('draft-name')).toHaveTextContent('Realtime Draft')
    );

    // The first pick is confirmed by the server but its v2 commit has not arrived yet.
    fireEvent.click(screen.getByRole('button', { name: 'Pick player 1' }));
    await waitFor(() => expect(pickPosts).toBe(1));
    fireEvent.click(screen.getByRole('button', { name: 'Pick player 1' }));
    await waitFor(() =>
      expect(screen.getByTestId('pick-feedback')).toHaveTextContent(
        'failed:That pick has already been made.'
      )
    );

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5300));
    });
    expect(screen.getByTestId('pick-feedback')).toHaveTextContent(
      'failed:That pick has already been made.'
    );
  }, 10_000);

  it('rejoins v2 when a connected socket never confirms a saved pick', async () => {
    const { socket, joins } = makeSocket((data, joinCount) =>
      joinCount === 1
        ? makeV2Acknowledgement(data.generation)
        : makeV2Acknowledgement(data.generation, { revision: 3, currentPick: 2, picks: [PICK] })
    );
    socketState.current = socket;
    fetchApi.mockImplementation(async (endpoint: string, init?: { method?: string }) => {
      if (endpoint === 'drafts/draft-1/picks' && init?.method === 'POST') {
        return { success: true, data: { currentPick: 2, pick: PICK } };
      }
      return EMPTY_PRIVATE_READ;
    });

    renderRoom();
    await waitFor(() =>
      expect(screen.getByTestId('draft-name')).toHaveTextContent('Realtime Draft')
    );
    expect(joins()).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: 'Pick player 1' }));
    expect(screen.getByTestId('pick-feedback')).toHaveTextContent('submitting:');

    await waitFor(() => expect(joins()).toBe(2), { timeout: 7000 });
    await waitFor(() => {
      expect(screen.getByTestId('pick-order')).toHaveTextContent('pick-1');
      expect(screen.getByTestId('current-pick')).toHaveTextContent('2');
      expect(screen.getByTestId('pick-feedback')).toHaveTextContent('none');
    });
  }, 10_000);

  it('names the pick it is made for in the pick request', async () => {
    fetchApi.mockImplementation(async (endpoint: string, init?: { method?: string }) => {
      if (endpoint === 'drafts/draft-1/picks' && init?.method === 'POST') {
        return { success: true, data: { currentPick: 2, isComplete: false, pick: PICK } };
      }
      if (endpoint === 'drafts/draft-1') return draftRead(2, 4);
      return EMPTY_PRIVATE_READ;
    });

    renderRoom();
    fireEvent.click(screen.getByRole('button', { name: 'Pick player 1' }));

    await waitFor(() => expect(pickPosts().length).toBe(1));
    expect(JSON.parse(pickPosts()[0][1].body)).toEqual({
      playerId: 'player-1',
      expectedOverall: 1,
    });
  });

  it('resyncs the board silently after a pick is refused', async () => {
    fetchApi.mockImplementation(async (endpoint: string, init?: { method?: string }) => {
      if (endpoint === 'drafts/draft-1/picks' && init?.method === 'POST') {
        throw Object.assign(new Error('That pick has already been made. The board has moved on.'), {
          status: 409,
        });
      }
      if (endpoint.startsWith('drafts/draft-1/picks?page=')) {
        // The worker made pick 1 with another player while this click was in flight.
        const autoPick = {
          ...PICK,
          auto: true,
          player: { id: 'player-2', name: 'Second Player', position: 'DEF', club: 'Geelong' },
        };
        return { success: true, data: { picks: [autoPick], pagination: { hasMore: false } } };
      }
      if (endpoint === 'drafts/draft-1') return draftRead(2, 4);
      return EMPTY_PRIVATE_READ;
    });

    renderRoom();
    fireEvent.click(screen.getByRole('button', { name: 'Pick player 1' }));

    await waitFor(() =>
      expect(screen.getByTestId('pick-feedback')).toHaveTextContent(
        'failed:That pick has already been made.'
      )
    );
    await waitFor(() => {
      expect(screen.getByTestId('pick-order')).toHaveTextContent('pick-1');
      expect(screen.getByTestId('current-pick')).toHaveTextContent('2');
    });
    expect(screen.getByTestId('pick-recovery')).toHaveTextContent('choose-another');
    expect(screen.getByTestId('draft-error')).toHaveTextContent('none');
  });

  it('keeps the room on screen when the background pick poll cannot read the draft', async () => {
    vi.useFakeTimers();
    fetchApi.mockImplementation(async (endpoint: string) => {
      if (endpoint.startsWith('drafts/draft-1/picks?')) {
        return { success: true, data: { picks: [PICK], pagination: { hasMore: false } } };
      }
      if (endpoint === 'drafts/draft-1') {
        throw Object.assign(new Error('Service unavailable'), { status: 503 });
      }
      return EMPTY_PRIVATE_READ;
    });

    renderRoom();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });

    expect(draftReads().length).toBeGreaterThan(0);
    expect(screen.getByTestId('draft-error')).toHaveTextContent('none');
    expect(screen.getByTestId('draft-name')).toHaveTextContent('Live Draft');
  });

  it('reads the draft with the HTTP cache bypassed so the clock is not computed from a 304 body', async () => {
    fetchApi.mockImplementation(async (endpoint: string) => {
      if (endpoint === 'drafts/draft-1') return draftRead(1, 3);
      return EMPTY_PRIVATE_READ;
    });

    renderRoom(null);

    await waitFor(() => expect(draftReads().length).toBeGreaterThan(0));
    expect(draftReads()[0][1]).toEqual(expect.objectContaining({ cache: 'no-store' }));
  });
});
