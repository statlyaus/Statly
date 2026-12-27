import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { describePickFailure, reducer } from '@/contexts/draft/draftReducer';
import {
  normalizeCommandPick,
  normalizeSnapshot,
  shouldHydratePersistedPicks,
} from '@/contexts/draft/draftNormalize';
import type { DraftState } from '@/contexts/draft/draftTypes';

const NOW = Date.parse('2026-12-12T00:00:00.000Z');

function makeState(overrides: Partial<DraftState> = {}): DraftState {
  return {
    draft: null,
    participants: [],
    picks: [],
    availablePlayers: [],
    draftReadiness: null,
    selectedCategories: [],
    categoryDirections: {},
    statSeason: null,
    statSeasons: [],
    watchlistItems: [],
    pendingWatchlistPlayerIds: [],
    liveState: {},
    connection: { status: 'disconnected' },
    isLoading: false,
    isSaving: false,
    error: null,
    pickFeedback: null,
    startFeedback: null,
    ...overrides,
  };
}

const rawPick = (playerId: string, overall = 1) => ({
  id: `pick-${playerId}`,
  overall,
  round: 1,
  slot: overall,
  player: { id: playerId, name: playerId, position: 'MID', club: 'Sydney' },
  member: { id: 'member-1', userId: 'user-1', displayName: 'Tester' },
  auto: false,
  madeAt: '2026-12-12T00:00:00.000Z',
});

describe('draft reducer recovery', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  it('keeps a pending resync when a database snapshot carries no picks', () => {
    const state = makeState({ connection: { status: 'reconnecting', needsResync: true } });
    // The draft read (GET /drafts/:id) has no picks key, so it cannot prove the board is whole.
    const next = reducer(state, {
      type: 'SET_SNAPSHOT',
      snapshot: normalizeSnapshot({ id: 'draft-1', status: 'LIVE', participants: [] } as any),
    });

    expect(next.connection.needsResync).toBe(true);
  });

  it('clears a pending resync once a snapshot carries the pick set', () => {
    const state = makeState({ connection: { status: 'reconnecting', needsResync: true } });
    const next = reducer(state, {
      type: 'SET_SNAPSHOT',
      snapshot: normalizeSnapshot({ draft: null, participants: [], picks: [] }),
    });

    expect(next.connection.needsResync).toBe(false);
  });

  it('keeps the room when a refresh carries no draft', () => {
    const { draft } = normalizeSnapshot({
      draft: { id: 'draft-1', currentPick: 3, status: 'LIVE' },
      participants: [],
    } as any);
    const state = makeState({ draft, isLoading: true });
    const next = reducer(state, { type: 'SET_SNAPSHOT', snapshot: normalizeSnapshot(null) });

    expect(next.draft).toBe(draft);
    expect(next.isLoading).toBe(false);
  });

  it('clears submitting feedback on a confirm timeout only for the same player', () => {
    const submitting = makeState({
      pickFeedback: { status: 'submitting', playerId: 'player-1' },
    });
    expect(
      reducer(submitting, { type: 'PICK_CONFIRM_TIMEOUT', playerId: 'player-1' }).pickFeedback
    ).toBeNull();
    expect(
      reducer(submitting, { type: 'PICK_CONFIRM_TIMEOUT', playerId: 'player-2' }).pickFeedback
    ).toEqual({ status: 'submitting', playerId: 'player-1' });
  });

  it('keeps a later failure banner when an earlier confirm timeout fires', () => {
    const failed = makeState({
      pickFeedback: {
        status: 'failed',
        playerId: 'player-1',
        message: 'That player was just drafted by someone else.',
        recovery: 'choose-another',
      },
    });

    const next = reducer(failed, { type: 'PICK_CONFIRM_TIMEOUT', playerId: 'player-1' });

    expect(next).toBe(failed);
  });

  it('settles the feedback of a pick that a persisted read shows as made', () => {
    const state = makeState({
      pickFeedback: {
        status: 'failed',
        playerId: 'player-1',
        message: 'We could not confirm whether your pick was saved. Refresh the room to check.',
        recovery: 'refresh',
      },
    });
    const pick = normalizeCommandPick(rawPick('player-1'), []);
    if (!pick) throw new Error('fixture pick did not normalize');

    const next = reducer(state, { type: 'SET_PERSISTED_PICKS', picks: [pick] });

    expect(next.pickFeedback).toBeNull();
  });

  it('records a v2 commit as a persisted sync so a v2-only room is not stale after a drop', () => {
    const state = makeState({ connection: { status: 'disconnected' } });
    const next = reducer(state, {
      type: 'APPLY_V2_COMMIT',
      deltas: [],
      throughSequence: 4,
      draftId: 'draft-1',
      generation: 1,
    });

    expect(next.connection.lastPersistedSyncAt).toBe(NOW);
  });
});

describe('describePickFailure', () => {
  const rejection = (status: number, message: string) =>
    Object.assign(new Error(message), { status });

  it('tells the manager the pick was made for them when their window closed', () => {
    expect(
      describePickFailure(rejection(409, 'Your pick window closed and the pick was made for you.'))
    ).toEqual({
      message: 'Your pick window closed and the pick was made for you.',
      recovery: 'choose-another',
    });
  });

  it('says the pick has already been made when the turn moved on or the slot was filled', () => {
    for (const serverMessage of [
      'That pick has already been made. The board has moved on.',
      'Pick slot already filled',
    ]) {
      expect(describePickFailure(rejection(409, serverMessage))).toEqual({
        message: 'That pick has already been made.',
        recovery: 'choose-another',
      });
    }
  });

  it('says the board changed and was refreshed when draft state changed under the pick', () => {
    for (const serverMessage of [
      'Draft state changed. Refresh and try again.',
      'Draft scheduling changed',
    ]) {
      expect(describePickFailure(rejection(409, serverMessage))).toEqual({
        message: "The board changed. It's been refreshed.",
        recovery: 'choose-another',
      });
    }
  });

  it("offers no retry when it is not the manager's turn", () => {
    expect(describePickFailure(rejection(400, 'Not your turn to pick'))).toEqual({
      message: "It's not your turn to pick.",
      recovery: 'choose-another',
    });
  });

  it('asks for another player when the player is already picked', () => {
    expect(describePickFailure(rejection(400, 'Player already picked'))).toEqual({
      message: 'That player has already been drafted. Choose another player.',
      recovery: 'choose-another',
    });
  });

  it('says the team has no open spot for that player and asks for another, with no retry', () => {
    expect(
      describePickFailure(rejection(400, 'No open roster spot for a midfield player'))
    ).toEqual({
      message: 'No open roster spot for a midfield player. Choose another player.',
      recovery: 'choose-another',
    });
  });

  it('shows the server reason without a futile retry for any other 400', () => {
    expect(describePickFailure(rejection(400, 'Roster is full'))).toEqual({
      message: 'Roster is full',
      recovery: 'choose-another',
    });
  });

  it('no longer treats 423 as a turn rejection', () => {
    expect(describePickFailure(rejection(423, 'Locked')).message).toBe('Locked');
  });

  it('asks for a refresh when the server gave no answer', () => {
    expect(describePickFailure(rejection(503, 'Service unavailable')).recovery).toBe('refresh');
    expect(describePickFailure(new Error('network')).recovery).toBe('refresh');
  });
});

describe('a pick a commissioner undid', () => {
  const player = (id: string) => ({ id, name: id, position: 'MID', club: 'Sydney' });
  const board = (currentPick: number) =>
    ({ id: 'draft-1', status: 'PAUSED', currentPick, totalPicks: 4, participants: [] }) as any;
  const twoPicks = () =>
    makeState({
      draft: normalizeSnapshot(board(3)).draft,
      picks: ['a', 'b'].map((id, index) => normalizeCommandPick(rawPick(id, index + 1), [])!),
      availablePlayers: [player('c')] as any,
      playerDirectory: { b: { ...player('b'), statlyZScore: 1.5 } } as any,
    });

  it('asks for the whole board when the turn goes back', () => {
    const fromRead = reducer(twoPicks(), {
      type: 'SET_SNAPSHOT',
      snapshot: normalizeSnapshot(board(2)),
    });
    expect(fromRead.connection.needsResync).toBe(true);

    const fromPatch = reducer(twoPicks(), {
      type: 'APPLY_DELTAS',
      source: 'persisted',
      deltas: [{ type: 'STATE_PATCH', payload: { draft: { currentPick: 2 } }, ts: NOW }],
    });
    expect(fromPatch.connection.needsResync).toBe(true);
  });

  it('forgets the pick count of an older read, so the room does not keep loading picks', () => {
    const state = twoPicks();
    const next = reducer(
      { ...state, draft: { ...state.draft, picksSummary: { count: 2 } } as any },
      {
        type: 'SET_SNAPSHOT',
        snapshot: {
          ...normalizeSnapshot(board(2)),
          picks: [normalizeCommandPick(rawPick('a'), [])!],
          includesPicks: true,
        },
      }
    );
    expect(shouldHydratePersistedPicks(next.draft, next.picks)).toBe(false);
  });

  it('puts the player back in the pool, with their ratings, once the board loads', () => {
    const next = reducer(twoPicks(), {
      type: 'SET_SNAPSHOT',
      snapshot: {
        ...normalizeSnapshot(board(2)),
        picks: [normalizeCommandPick(rawPick('a'), [])!],
        includesPicks: true,
      },
    });
    expect(next.picks.map((pick) => pick.player.id)).toEqual(['a']);
    expect(next.availablePlayers).toEqual([
      expect.objectContaining({ id: 'c' }),
      expect.objectContaining({ id: 'b', statlyZScore: 1.5 }),
    ]);
    expect(next.connection.needsResync).toBe(false);
  });
});
