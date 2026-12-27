import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Server as SocketIOServer, Socket as SocketIOSocket } from 'socket.io';

import type { SocialRealtimeEnvelope } from '@/types/social';

const mocks = vi.hoisted(() => ({
  listUsersBlocking: vi.fn(async () => new Set<string>()),
  ensureActiveLeagueSeason: vi.fn(),
  getLeagueMembershipAccess: vi.fn(),
  loggerError: vi.fn(),
  loggerWarn: vi.fn(),
  pubSubPublish: vi.fn(),
  pubSubStart: vi.fn(),
  privateConversationAudience: vi.fn(),
  privateTradeAudience: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({ prisma: {} }));

vi.mock('./socialBlocks', () => ({ listUsersBlocking: mocks.listUsersBlocking }));

vi.mock('./socialConversations', () => ({
  privateConversationAudience: mocks.privateConversationAudience,
}));

vi.mock('@/server/leagues/trades/tradeAudience', () => ({
  privateTradeAudience: mocks.privateTradeAudience,
}));

vi.mock('@/server/leagues/membership', () => ({
  getLeagueMembershipAccess: mocks.getLeagueMembershipAccess,
}));

vi.mock('./socialAccess', () => ({
  ensureActiveLeagueSeason: mocks.ensureActiveLeagueSeason,
}));

vi.mock('@/lib/logger', () => ({
  logger: {
    error: mocks.loggerError,
    warn: mocks.loggerWarn,
  },
}));

vi.mock('./socialPubSub', () => ({
  socialPubSub: {
    publish: mocks.pubSubPublish,
    start: mocks.pubSubStart,
  },
}));

import { leagueSeasonSocialRoom } from '@/server/realtime/roomNames';

import {
  attachLeagueSocialSocketHandlers,
  broadcastLeagueSocialEvent,
  publishLeagueSocialRealtimeEvent,
  type SocialSocketAcknowledgement,
} from './socialSocket';

const SEASON_2026_ROOM = 'social:league:league-1:season:season-2026';

type EventHandler = (...args: any[]) => unknown;

function createSocket(userId: string | null = 'user-1', rooms: string[] = []) {
  const handlers = new Map<string, EventHandler>();
  const socket = {
    id: 'socket-1',
    connected: true,
    data: userId ? { userId } : {},
    rooms: new Set<string>(rooms),
    on: vi.fn((event: string, handler: EventHandler) => {
      handlers.set(event, handler);
      return socket;
    }),
    join: vi.fn(async (room: string) => {
      socket.rooms.add(room);
    }),
    leave: vi.fn(async (room: string) => {
      socket.rooms.delete(room);
    }),
    emit: vi.fn(),
  };

  return {
    handlers,
    socket: socket as unknown as SocketIOSocket,
    join: socket.join,
    leave: socket.leave,
    emit: socket.emit,
  };
}

function localIo(sockets: SocketIOSocket[]) {
  return {
    local: { in: () => ({ fetchSockets: async () => sockets }) },
  } as unknown as SocketIOServer;
}

/** Like the Socket.IO adapter: a room holds exactly the sockets that joined it. */
function roomAwareIo(sockets: SocketIOSocket[]) {
  return {
    local: {
      in: (room: string) => ({
        fetchSockets: async () => sockets.filter((socket) => socket.rooms.has(room)),
      }),
    },
  } as unknown as SocketIOServer;
}

function attachSocket(socket: SocketIOSocket) {
  let connectionHandler: EventHandler | undefined;
  const emit = vi.fn();
  const to = vi.fn(() => ({ emit }));
  const inRoom = vi.fn(() => ({ fetchSockets: vi.fn(async () => [socket]) }));
  const globalInRoom = vi.fn();
  const io = {
    on: vi.fn((event: string, handler: EventHandler) => {
      if (event === 'connection') connectionHandler = handler;
      return io;
    }),
    to,
    in: globalInRoom,
    local: { in: inRoom },
  };

  attachLeagueSocialSocketHandlers(io as unknown as SocketIOServer);
  expect(connectionHandler).toBeTypeOf('function');
  connectionHandler?.(socket);

  return {
    emit,
    io: io as unknown as SocketIOServer,
    to,
    inRoom,
    globalInRoom,
  };
}

async function invokeWithAcknowledgement(
  handler: EventHandler | undefined,
  request: unknown
): Promise<SocialSocketAcknowledgement> {
  if (!handler) throw new Error('Socket handler was not registered');

  return new Promise((resolve, reject) => {
    Promise.resolve(handler(request, resolve)).catch(reject);
  });
}

describe('league social socket sidecar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getLeagueMembershipAccess.mockResolvedValue({
      leagueId: 'league-1',
      userId: 'user-1',
      memberId: 'member-1',
      isMember: true,
      canManage: false,
    });
    mocks.ensureActiveLeagueSeason.mockResolvedValue('season-2026');
    mocks.pubSubPublish.mockResolvedValue(undefined);
  });

  it('rechecks current membership on every join and joins only the active league season room', async () => {
    const socketState = createSocket();
    attachSocket(socketState.socket);

    const first = await invokeWithAcknowledgement(socketState.handlers.get('social:join'), {
      leagueId: 'league-1',
    });
    const second = await invokeWithAcknowledgement(socketState.handlers.get('social:join'), {
      leagueId: 'league-1',
    });

    expect(mocks.getLeagueMembershipAccess).toHaveBeenCalledTimes(2);
    expect(mocks.getLeagueMembershipAccess).toHaveBeenNthCalledWith(1, 'league-1', 'user-1');
    expect(mocks.getLeagueMembershipAccess).toHaveBeenNthCalledWith(2, 'league-1', 'user-1');
    expect(mocks.ensureActiveLeagueSeason).toHaveBeenCalledWith('league-1');
    expect(socketState.join).toHaveBeenCalledTimes(2);
    expect(socketState.join).toHaveBeenCalledWith(SEASON_2026_ROOM);
    expect(first).toEqual({
      ok: true,
      leagueId: 'league-1',
      seasonId: 'season-2026',
      room: SEASON_2026_ROOM,
    });
    expect(second).toEqual(first);
  });

  it('acknowledges unauthenticated, invalid, and non-member joins without joining', async () => {
    const unauthenticated = createSocket(null);
    attachSocket(unauthenticated.socket);

    await expect(
      invokeWithAcknowledgement(unauthenticated.handlers.get('social:join'), {
        leagueId: 'league-1',
      })
    ).resolves.toMatchObject({
      ok: false,
      error: { code: 'UNAUTHORIZED' },
    });
    expect(mocks.getLeagueMembershipAccess).not.toHaveBeenCalled();
    expect(unauthenticated.join).not.toHaveBeenCalled();

    const authenticated = createSocket();
    attachSocket(authenticated.socket);
    await expect(
      invokeWithAcknowledgement(authenticated.handlers.get('social:join'), {
        leagueId: '   ',
      })
    ).resolves.toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' },
    });

    mocks.getLeagueMembershipAccess.mockResolvedValueOnce({
      leagueId: 'league-1',
      userId: 'user-1',
      isMember: false,
      canManage: false,
    });
    await expect(
      invokeWithAcknowledgement(authenticated.handlers.get('social:join'), {
        leagueId: 'league-1',
      })
    ).resolves.toMatchObject({
      ok: false,
      error: { code: 'FORBIDDEN' },
    });
    expect(authenticated.join).not.toHaveBeenCalled();
  });

  it('accepts a client-named season only when it is the season the member belongs to', async () => {
    const socketState = createSocket();
    attachSocket(socketState.socket);

    await expect(
      invokeWithAcknowledgement(socketState.handlers.get('social:join'), {
        leagueId: 'league-1',
        seasonId: 'season-2025',
      })
    ).resolves.toEqual({
      ok: false,
      error: { code: 'FORBIDDEN', message: 'Membership of that league season is required' },
    });
    expect(socketState.join).not.toHaveBeenCalled();

    await expect(
      invokeWithAcknowledgement(socketState.handlers.get('social:join'), {
        leagueId: 'league-1',
        seasonId: 'bad:season',
      })
    ).resolves.toMatchObject({ ok: false, error: { code: 'VALIDATION' } });
    expect(socketState.join).not.toHaveBeenCalled();

    await expect(
      invokeWithAcknowledgement(socketState.handlers.get('social:join'), {
        leagueId: 'league-1',
        seasonId: 'season-2026',
      })
    ).resolves.toMatchObject({ ok: true, room: SEASON_2026_ROOM });
  });

  it('refuses a join for a league with no Prisma season instead of failing internally', async () => {
    const { SocialError } = await import('./socialErrors');
    mocks.ensureActiveLeagueSeason.mockRejectedValueOnce(
      new SocialError('NOT_FOUND', 'League not found')
    );
    const socketState = createSocket();
    attachSocket(socketState.socket);

    await expect(
      invokeWithAcknowledgement(socketState.handlers.get('social:join'), { leagueId: 'league-1' })
    ).resolves.toMatchObject({ ok: false, error: { code: 'FORBIDDEN' } });
    expect(socketState.join).not.toHaveBeenCalled();
    expect(mocks.loggerError).not.toHaveBeenCalled();
  });

  it('moves a rejoining socket out of an earlier season room of the same league', async () => {
    const otherLeagueRoom = leagueSeasonSocialRoom('league-2', 'season-x');
    const earlierSeasonRoom = leagueSeasonSocialRoom('league-1', 'season-2025');
    const socketState = createSocket('user-1', [earlierSeasonRoom, otherLeagueRoom]);
    attachSocket(socketState.socket);

    await invokeWithAcknowledgement(socketState.handlers.get('social:join'), {
      leagueId: 'league-1',
    });

    expect([...socketState.socket.rooms].sort()).toEqual(
      [otherLeagueRoom, SEASON_2026_ROOM].sort()
    );
  });

  it('ends in the newest season when an older overlapping join answers last', async () => {
    let answerOldSeason: ((seasonId: string) => void) | undefined;
    mocks.ensureActiveLeagueSeason
      .mockReset()
      .mockImplementationOnce(() => new Promise((resolve) => (answerOldSeason = resolve)))
      .mockResolvedValue('season-2027');
    const socketState = createSocket();
    attachSocket(socketState.socket);
    const join = socketState.handlers.get('social:join');

    const older = invokeWithAcknowledgement(join, { leagueId: 'league-1' });
    const newer = invokeWithAcknowledgement(join, { leagueId: 'league-1' });
    await new Promise((resolve) => setImmediate(resolve));
    answerOldSeason?.('season-2026');
    await older;

    await expect(newer).resolves.toMatchObject({ ok: true, seasonId: 'season-2027' });
    expect([...socketState.socket.rooms]).toEqual([
      leagueSeasonSocialRoom('league-1', 'season-2027'),
    ]);
  });

  it('gives up a hung join after 10 seconds, and never lets it into a room later', async () => {
    vi.useFakeTimers();
    try {
      let answerHung: ((seasonId: string) => void) | undefined;
      mocks.ensureActiveLeagueSeason
        .mockReset()
        .mockImplementationOnce(() => new Promise((resolve) => (answerHung = resolve)))
        .mockResolvedValue('season-2027');
      const socketState = createSocket();
      attachSocket(socketState.socket);
      const join = socketState.handlers.get('social:join');
      const hungAnswer = vi.fn();
      const nextAnswer = vi.fn();

      const hung = join?.({ leagueId: 'league-1' }, hungAnswer);
      const next = join?.({ leagueId: 'league-1' }, nextAnswer);
      // Another league does not wait for it.
      await join?.({ leagueId: 'league-2' }, vi.fn());
      expect([...socketState.socket.rooms]).toEqual([
        leagueSeasonSocialRoom('league-2', 'season-2027'),
      ]);
      expect(nextAnswer).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(10_000);
      await Promise.all([hung, next]);
      expect(nextAnswer).toHaveBeenCalledWith(expect.objectContaining({ ok: true }));

      const rooms = [...socketState.socket.rooms];
      answerHung?.('season-2026');
      await vi.advanceTimersByTimeAsync(0);
      expect([...socketState.socket.rooms]).toEqual(rooms);
      expect(hungAnswer).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not join a room for a socket that has disconnected', async () => {
    let answerSeason: ((seasonId: string) => void) | undefined;
    mocks.ensureActiveLeagueSeason
      .mockReset()
      .mockImplementationOnce(() => new Promise((resolve) => (answerSeason = resolve)));
    const socketState = createSocket();
    attachSocket(socketState.socket);
    const join = socketState.handlers.get('social:join');

    const running = join?.({ leagueId: 'league-1' }, vi.fn());
    const queued = join?.({ leagueId: 'league-1' }, vi.fn());
    await new Promise((resolve) => setImmediate(resolve));
    Object.assign(socketState.socket, { connected: false });
    answerSeason?.('season-2026');
    await Promise.all([running, queued]);

    expect(socketState.join).not.toHaveBeenCalled();
    // The queued one returned before asking the database anything.
    expect(mocks.getLeagueMembershipAccess).toHaveBeenCalledTimes(1);
  });

  it('stays out of the room when the leave arrives while a join is still running', async () => {
    let answerSeason: ((seasonId: string) => void) | undefined;
    mocks.ensureActiveLeagueSeason
      .mockReset()
      .mockImplementationOnce(() => new Promise((resolve) => (answerSeason = resolve)));
    const socketState = createSocket();
    attachSocket(socketState.socket);

    const join = invokeWithAcknowledgement(socketState.handlers.get('social:join'), {
      leagueId: 'league-1',
    });
    const leave = invokeWithAcknowledgement(socketState.handlers.get('social:leave'), {
      leagueId: 'league-1',
    });
    await new Promise((resolve) => setImmediate(resolve));
    answerSeason?.('season-2026');
    await Promise.all([join, leave]);

    expect([...socketState.socket.rooms]).toEqual([]);
  });

  it('leaves every season room of the league and exposes no socket handlers for social writes', async () => {
    const otherLeagueRoom = leagueSeasonSocialRoom('league-2', 'season-x');
    const earlierSeasonRoom = leagueSeasonSocialRoom('league-1', 'season-2025');
    const socketState = createSocket('user-1', [
      SEASON_2026_ROOM,
      earlierSeasonRoom,
      otherLeagueRoom,
      'draft:draft-1',
    ]);
    attachSocket(socketState.socket);

    const result = await invokeWithAcknowledgement(socketState.handlers.get('social:leave'), {
      leagueId: 'league-1',
    });

    expect(result).toEqual({
      ok: true,
      leagueId: 'league-1',
      rooms: [SEASON_2026_ROOM, earlierSeasonRoom],
    });
    expect([...socketState.socket.rooms].sort()).toEqual(['draft:draft-1', otherLeagueRoom].sort());
    expect(Array.from(socketState.handlers.keys()).sort()).toEqual(['social:join', 'social:leave']);
  });

  it('rate limits repeated join attempts per socket', async () => {
    const socketState = createSocket();
    attachSocket(socketState.socket);
    const joinHandler = socketState.handlers.get('social:join');

    for (let attempt = 0; attempt < 10; attempt += 1) {
      await expect(
        invokeWithAcknowledgement(joinHandler, { leagueId: 'league-1' })
      ).resolves.toMatchObject({ ok: true });
    }

    await expect(
      invokeWithAcknowledgement(joinHandler, { leagueId: 'league-1' })
    ).resolves.toMatchObject({
      ok: false,
      error: {
        code: 'RATE_LIMITED',
        retryAfterMs: expect.any(Number),
      },
    });
    expect(mocks.getLeagueMembershipAccess).toHaveBeenCalledTimes(10);
    expect(socketState.join).toHaveBeenCalledTimes(10);
  });

  it('settles without throwing when a client sends no payload or a non-function acknowledgement', async () => {
    const socketState = createSocket();
    attachSocket(socketState.socket);
    const joinHandler = socketState.handlers.get('social:join');
    const leaveHandler = socketState.handlers.get('social:leave');

    for (const handler of [joinHandler, leaveHandler]) {
      await expect(Promise.resolve(handler?.())).resolves.toBeUndefined();
      await expect(Promise.resolve(handler?.('league-1', 1))).resolves.toBeUndefined();
      await expect(Promise.resolve(handler?.({ leagueId: 'league-1' }, {}))).resolves.toBe(
        undefined
      );
    }
    await expect(invokeWithAcknowledgement(joinHandler, undefined)).resolves.toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' },
    });

    mocks.getLeagueMembershipAccess.mockRejectedValueOnce(new Error('database down'));
    await expect(
      Promise.resolve(joinHandler?.({ leagueId: 'league-1' }, 'not-a-function'))
    ).resolves.toBeUndefined();
  });

  it('broadcasts typed envelopes only to current members in their league season room', async () => {
    const socketState = createSocket();
    const ioState = attachSocket(socketState.socket);
    const envelope: SocialRealtimeEnvelope = {
      id: 'event-1',
      sequence: 7,
      leagueId: 'league-1',
      seasonId: 'season-2026',
      channel: 'chat',
      event: 'social:message',
      payload: { messageId: 'message-1' },
      occurredAt: '2026-07-19T10:00:00.000Z',
    };

    await broadcastLeagueSocialEvent(ioState.io, envelope);

    expect(ioState.inRoom).toHaveBeenCalledWith(SEASON_2026_ROOM);
    expect(ioState.globalInRoom).not.toHaveBeenCalled();
    expect(socketState.emit).toHaveBeenCalledWith('social:message', envelope);
  });

  it('delivers a DM or group event only to the members the database names', async () => {
    const member = createSocket('user-1');
    const outsider = createSocket('user-2');
    mocks.privateConversationAudience.mockResolvedValueOnce(new Set(['user-1']));
    const envelope: SocialRealtimeEnvelope = {
      id: 'event-dm',
      sequence: 9,
      leagueId: 'league-1',
      seasonId: 'season-2026',
      conversationId: 'dm-1',
      channel: 'chat',
      event: 'social:message',
      payload: { messageId: 'message-dm' },
      occurredAt: '2026-07-19T10:00:00.000Z',
    };

    await broadcastLeagueSocialEvent(localIo([member.socket, outsider.socket]), envelope);

    expect(mocks.privateConversationAudience).toHaveBeenCalledWith(expect.anything(), 'dm-1');
    expect(member.emit).toHaveBeenCalledWith('social:message', envelope);
    expect(outsider.emit).not.toHaveBeenCalled();
  });

  it('keeps a coach’s chat and board content from anyone who has blocked them', async () => {
    const blocker = createSocket('user-1');
    const other = createSocket('user-2');
    const base = {
      id: 'event-1',
      sequence: 9,
      leagueId: 'league-1',
      seasonId: 'season-2026',
      occurredAt: '2026-07-19T10:00:00.000Z',
    } as const;
    const author = { userId: 'user-9', memberId: 'member-9' };
    const written = [
      { channel: 'chat', event: 'social:message', payload: { content: 'Hello', author } },
      { channel: 'board', event: 'social:post', payload: { title: 'Hello', author } },
      { channel: 'board', event: 'social:reply', payload: { body: 'Hello', author } },
    ].map((event) => ({ ...base, ...event }) as unknown as SocialRealtimeEnvelope);
    mocks.listUsersBlocking.mockResolvedValue(new Set(['user-1']));

    for (const envelope of written) {
      await broadcastLeagueSocialEvent(localIo([blocker.socket, other.socket]), envelope);
    }

    expect(mocks.listUsersBlocking).toHaveBeenCalledWith('user-9', ['user-1', 'user-2']);
    expect(blocker.emit).not.toHaveBeenCalled();
    expect(other.emit).toHaveBeenCalledTimes(written.length);
    mocks.listUsersBlocking.mockResolvedValue(new Set());
  });

  it('delivers a private trade update only to the two teams in the trade', async () => {
    const party = createSocket('user-1');
    const outsider = createSocket('user-2');
    mocks.privateTradeAudience.mockResolvedValueOnce(new Set(['user-1']));
    const envelope: SocialRealtimeEnvelope = {
      id: 'event-trade',
      sequence: 10,
      leagueId: 'league-1',
      seasonId: 'season-2026',
      channel: 'activity',
      event: 'trade:update',
      payload: {
        threadId: 'thread-1',
        offerId: 'offer-1',
        eventType: 'trade:proposed',
        status: 'OPEN',
      },
      occurredAt: '2026-07-19T10:00:00.000Z',
    };

    await broadcastLeagueSocialEvent(localIo([party.socket, outsider.socket]), envelope);

    expect(mocks.privateTradeAudience).toHaveBeenCalledWith(expect.anything(), envelope);
    expect(party.emit).toHaveBeenCalledWith('trade:update', envelope);
    expect(outsider.emit).not.toHaveBeenCalled();
  });

  it('delivers a read receipt only to its own member and checks membership once per member', async () => {
    const ownTab = createSocket();
    const ownOtherTab = createSocket();
    const otherMember = createSocket('user-2');
    const sockets = [ownTab.socket, ownOtherTab.socket, otherMember.socket];
    const base = {
      id: 'event-1',
      sequence: 7,
      leagueId: 'league-1',
      seasonId: 'season-2026',
      channel: 'chat',
      occurredAt: '2026-07-19T10:00:00.000Z',
    } as const;
    await broadcastLeagueSocialEvent(localIo(sockets), {
      ...base,
      event: 'social:read-state',
      payload: { userId: 'user-1', channel: 'chat', sequence: 7 },
    } as unknown as SocialRealtimeEnvelope);

    expect(ownTab.emit).toHaveBeenCalledTimes(1);
    expect(ownOtherTab.emit).toHaveBeenCalledTimes(1);
    expect(otherMember.emit).not.toHaveBeenCalled();
    expect(mocks.getLeagueMembershipAccess).toHaveBeenCalledTimes(1);

    await broadcastLeagueSocialEvent(localIo(sockets), {
      ...base,
      event: 'social:read-state',
      payload: { channel: 'chat', sequence: 7 },
    } as unknown as SocialRealtimeEnvelope);

    expect(ownTab.emit).toHaveBeenCalledTimes(1);
    expect(otherMember.emit).not.toHaveBeenCalled();
  });

  it('removes former members from the room before delivering future events', async () => {
    const socketState = createSocket();
    const ioState = attachSocket(socketState.socket);
    mocks.getLeagueMembershipAccess.mockResolvedValueOnce({
      leagueId: 'league-1',
      userId: 'user-1',
      isMember: false,
      canManage: false,
    });
    const envelope: SocialRealtimeEnvelope = {
      id: 'event-2',
      sequence: 8,
      leagueId: 'league-1',
      seasonId: 'season-2026',
      channel: 'chat',
      event: 'social:message',
      payload: { messageId: 'message-2' },
      occurredAt: '2026-07-19T10:00:01.000Z',
    };

    await broadcastLeagueSocialEvent(ioState.io, envelope);

    expect(socketState.leave).toHaveBeenCalledWith(SEASON_2026_ROOM);
    expect(socketState.emit).not.toHaveBeenCalled();
  });

  it('never delivers a season A event to a socket in the season B room of the same league', async () => {
    const seasonA = createSocket('user-1', [leagueSeasonSocialRoom('league-1', 'season-a')]);
    const seasonB = createSocket('user-2', [leagueSeasonSocialRoom('league-1', 'season-b')]);
    const envelope: SocialRealtimeEnvelope = {
      id: 'event-a',
      sequence: 1,
      leagueId: 'league-1',
      seasonId: 'season-a',
      channel: 'activity',
      event: 'trade:update',
      payload: { threadId: 'thread-1' },
      occurredAt: '2026-07-19T10:00:00.000Z',
    };

    await broadcastLeagueSocialEvent(roomAwareIo([seasonA.socket, seasonB.socket]), envelope);

    expect(seasonA.emit).toHaveBeenCalledWith('trade:update', envelope);
    expect(seasonB.emit).not.toHaveBeenCalled();
  });

  it('keeps delivering to other sockets when one membership lookup fails', async () => {
    const failing = createSocket('user-1');
    const healthy = createSocket('user-2');
    mocks.getLeagueMembershipAccess
      .mockRejectedValueOnce(new Error('db down'))
      .mockResolvedValueOnce({
        leagueId: 'league-1',
        userId: 'user-2',
        isMember: true,
        canManage: false,
      });
    const envelope: SocialRealtimeEnvelope = {
      id: 'event-3',
      sequence: 9,
      leagueId: 'league-1',
      seasonId: 'season-2026',
      channel: 'chat',
      event: 'social:message',
      payload: { messageId: 'message-3' },
      occurredAt: '2026-07-19T10:00:02.000Z',
    };

    await expect(
      broadcastLeagueSocialEvent(localIo([failing.socket, healthy.socket]), envelope)
    ).resolves.toBeUndefined();

    expect(healthy.emit).toHaveBeenCalledWith('social:message', envelope);
    expect(mocks.loggerError).toHaveBeenCalledWith(
      'Failed to deliver league social event to a socket',
      expect.objectContaining({ leagueId: 'league-1', error: 'db down' })
    );
  });

  it('publishes to other instances even when local delivery throws', async () => {
    const envelope: SocialRealtimeEnvelope = {
      id: 'event-4',
      sequence: 10,
      leagueId: 'league-1',
      seasonId: 'season-2026',
      channel: 'chat',
      event: 'social:message',
      payload: { messageId: 'message-4' },
      occurredAt: '2026-07-19T10:00:03.000Z',
    };
    const io = {
      local: {
        in: () => ({
          fetchSockets: async () => {
            throw new Error('adapter down');
          },
        }),
      },
    } as unknown as SocketIOServer;

    await expect(publishLeagueSocialRealtimeEvent(io, envelope)).rejects.toThrow('adapter down');

    expect(mocks.pubSubPublish).toHaveBeenCalledWith(envelope);
  });

  it('fans published events out locally and through shared pubsub', async () => {
    const socketState = createSocket();
    const ioState = attachSocket(socketState.socket);
    const envelope: SocialRealtimeEnvelope = {
      id: 'event-3',
      sequence: 9,
      leagueId: 'league-1',
      seasonId: 'season-2026',
      channel: 'board',
      event: 'social:post',
      payload: { postId: 'post-1' },
      occurredAt: '2026-07-19T10:00:02.000Z',
    };

    await publishLeagueSocialRealtimeEvent(ioState.io, envelope);

    expect(socketState.emit).toHaveBeenCalledWith('social:post', envelope);
    expect(mocks.pubSubPublish).toHaveBeenCalledWith(envelope);
  });
});
