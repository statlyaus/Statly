import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  followLeagueSocialSeason,
  LEAGUE_SOCIAL_JOIN_TIMEOUT_MS,
  leagueSocialRoomSeason,
  subscribeLeagueSocialRoom,
} from './leagueSocialRoom';

type Handler = (...args: unknown[]) => void;

function createSocket(connected = true) {
  const handlers = new Map<string, Set<Handler>>();
  const socket = {
    connected,
    emit: vi.fn(),
    on: vi.fn((event: string, handler: Handler) => {
      if (!handlers.has(event)) handlers.set(event, new Set());
      handlers.get(event)?.add(handler);
    }),
    off: vi.fn((event: string, handler: Handler) => {
      handlers.get(event)?.delete(handler);
    }),
  };
  const fire = (event: string, value?: unknown) =>
    [...(handlers.get(event) ?? [])].forEach((handler) => handler(value));
  const emitted = (event: string) => socket.emit.mock.calls.filter(([name]) => name === event);
  const answerJoin = (index: number, acknowledgement?: { ok?: boolean; seasonId?: string }) => {
    const call = emitted('social:join')[index];
    (call?.[2] as (value?: unknown) => void)(acknowledgement);
  };
  return { socket, fire, emitted, answerJoin, handlers };
}

describe('subscribeLeagueSocialRoom', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('joins once for several subscribers and leaves only when the last one goes', () => {
    const { socket, emitted, answerJoin } = createSocket();
    const chat = vi.fn();
    const trades = vi.fn();

    const leaveChat = subscribeLeagueSocialRoom(socket, 'league-1', chat);
    answerJoin(0, { ok: true });
    const leaveTrades = subscribeLeagueSocialRoom(socket, 'league-1', trades);

    expect(emitted('social:join')).toHaveLength(1);
    expect(chat).toHaveBeenLastCalledWith('live');
    expect(trades).toHaveBeenLastCalledWith('live');

    leaveChat();
    expect(emitted('social:leave')).toHaveLength(0);

    leaveTrades();
    expect(emitted('social:leave')).toEqual([['social:leave', { leagueId: 'league-1' }]]);
  });

  it('keeps separate rooms per league', () => {
    const { socket, emitted } = createSocket();
    const leaveOne = subscribeLeagueSocialRoom(socket, 'league-1', vi.fn());
    subscribeLeagueSocialRoom(socket, 'league-2', vi.fn());

    leaveOne();

    expect(emitted('social:join')).toHaveLength(2);
    expect(emitted('social:leave')).toEqual([['social:leave', { leagueId: 'league-1' }]]);
  });

  it('reports a refused join and an unanswered join differently', () => {
    const refused = createSocket();
    const refusedListener = vi.fn();
    subscribeLeagueSocialRoom(refused.socket, 'league-1', refusedListener);
    refused.answerJoin(0, { ok: false });
    expect(refusedListener).toHaveBeenLastCalledWith('refused');

    const silent = createSocket();
    const silentListener = vi.fn();
    subscribeLeagueSocialRoom(silent.socket, 'league-1', silentListener);
    expect(silentListener).toHaveBeenLastCalledWith('joining');
    vi.advanceTimersByTime(LEAGUE_SOCIAL_JOIN_TIMEOUT_MS);
    expect(silentListener).toHaveBeenLastCalledWith('unavailable');
  });

  it('does not join while disconnected, then rejoins and reports live on every connect', () => {
    const { socket, fire, emitted, answerJoin } = createSocket(false);
    const listener = vi.fn();
    subscribeLeagueSocialRoom(socket, 'league-1', listener);

    expect(emitted('social:join')).toHaveLength(0);
    expect(listener).toHaveBeenLastCalledWith('unavailable');

    fire('connect');
    answerJoin(0, { ok: true });
    expect(listener).toHaveBeenLastCalledWith('live');

    fire('disconnect');
    expect(listener).toHaveBeenLastCalledWith('unavailable');

    fire('connect');
    answerJoin(1, { ok: true });
    expect(listener.mock.calls.filter(([status]) => status === 'live')).toHaveLength(2);
  });

  it('ignores a late answer to a join the disconnect abandoned', () => {
    const { socket, fire, answerJoin } = createSocket();
    const listener = vi.fn();
    subscribeLeagueSocialRoom(socket, 'league-1', listener);

    fire('disconnect');
    answerJoin(0, { ok: true });

    expect(listener).toHaveBeenLastCalledWith('unavailable');
  });

  it('removes its socket handlers and ignores a second unsubscribe', () => {
    const { socket, emitted, handlers } = createSocket();
    const leave = subscribeLeagueSocialRoom(socket, 'league-1', vi.fn());

    leave();
    leave();

    expect(emitted('social:leave')).toHaveLength(1);
    expect(handlers.get('connect')?.size).toBe(0);
    expect(handlers.get('disconnect')?.size).toBe(0);
    expect(handlers.get('social:season-started')?.size).toBe(0);
  });

  describe('when the league starts its next season', () => {
    const seasonStarted = (seasonId: string, leagueId = 'league-1') => ({
      leagueId,
      seasonId: 'season-1',
      event: 'social:season-started',
      payload: { seasonId },
    });

    it('joins again once for every subscriber and reports live for the new season', () => {
      const { socket, fire, emitted, answerJoin } = createSocket();
      const chat = vi.fn();
      const badge = vi.fn();
      subscribeLeagueSocialRoom(socket, 'league-1', chat);
      subscribeLeagueSocialRoom(socket, 'league-1', badge);
      answerJoin(0, { ok: true, seasonId: 'season-1' });

      fire('social:season-started', seasonStarted('season-2', 'league-2'));
      expect(emitted('social:join')).toHaveLength(1);

      fire('social:season-started', seasonStarted('season-2'));
      expect(emitted('social:join')).toHaveLength(2);
      answerJoin(1, { ok: true, seasonId: 'season-2' });

      expect(leagueSocialRoomSeason(socket, 'league-1')).toBe('season-2');
      for (const listener of [chat, badge]) {
        expect(listener.mock.calls.filter(([status]) => status === 'live')).toHaveLength(2);
      }

      // Delivery is at least once: a repeat changes nothing.
      fire('social:season-started', seasonStarted('season-2'));
      expect(emitted('social:join')).toHaveLength(2);
    });

    it('does not let a late answer for the old season win over the newer join', () => {
      const { socket, fire, emitted, answerJoin } = createSocket();
      const listener = vi.fn();
      subscribeLeagueSocialRoom(socket, 'league-1', listener);

      // The first join is still unanswered when the signal arrives.
      fire('social:season-started', seasonStarted('season-2'));
      expect(emitted('social:join')).toHaveLength(2);
      answerJoin(1, { ok: true, seasonId: 'season-2' });
      answerJoin(0, { ok: true, seasonId: 'season-1' });

      expect(leagueSocialRoomSeason(socket, 'league-1')).toBe('season-2');
      expect(listener.mock.calls.filter(([status]) => status === 'live')).toHaveLength(1);
    });

    it('moves without the signal when a response names another season', () => {
      const { socket, emitted, answerJoin } = createSocket();
      subscribeLeagueSocialRoom(socket, 'league-1', vi.fn());
      followLeagueSocialSeason(socket, 'league-1', 'season-1');
      expect(emitted('social:join')).toHaveLength(1);
      answerJoin(0, { ok: true, seasonId: 'season-1' });

      followLeagueSocialSeason(socket, 'league-1', 'season-1');
      expect(emitted('social:join')).toHaveLength(1);

      followLeagueSocialSeason(socket, 'league-1', 'season-2');
      // The chat and the badge can both notice; the join in flight serves them all.
      followLeagueSocialSeason(socket, 'league-1', 'season-2');
      expect(emitted('social:join')).toHaveLength(2);
    });
  });
});
