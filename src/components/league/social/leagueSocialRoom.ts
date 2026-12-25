import type { SocialRealtimeEnvelope } from '@/types/social';

/**
 * One shared subscription to a league's social room per socket.
 *
 * League chat, the unread badge and the Trade Centre all listen in the same Socket.IO room, and
 * `social:leave` removes the socket from it for everyone. So the room is joined when the first
 * screen subscribes and left only when the last one unsubscribes.
 *
 * The room belongs to one season. When the league starts its next season the server tells the old
 * room, and the socket joins again to be moved. If that signal is lost, `followLeagueSocialSeason`
 * does the same as soon as any response names another season.
 */

export type LeagueSocialRoomStatus =
  /** A join is in flight. */
  | 'joining'
  /** The server admitted the socket; events are being delivered. */
  | 'live'
  /** No Socket.IO process, a disconnected socket, or a join the server never answered. */
  | 'unavailable'
  /** The server answered and refused the join. */
  | 'refused';

export interface LeagueSocialRoomSocket {
  connected: boolean;
  emit: (event: string, ...args: unknown[]) => unknown;
  on: (event: string, handler: (value?: unknown) => void) => unknown;
  off: (event: string, handler: (value?: unknown) => void) => unknown;
}

type Listener = (status: LeagueSocialRoomStatus) => void;

interface RoomEntry {
  listeners: Set<Listener>;
  status: LeagueSocialRoomStatus;
  /** The season the server last admitted the socket to; null before the first answer. */
  seasonId: string | null;
  attempt: number;
  timeoutId: ReturnType<typeof setTimeout> | null;
  handleConnect: () => void;
  handleDisconnect: () => void;
  handleSeasonStarted: (value?: unknown) => void;
}

interface JoinAcknowledgement {
  ok?: boolean;
  seasonId?: string;
}

export const LEAGUE_SOCIAL_JOIN_TIMEOUT_MS = 5_000;
const SEASON_STARTED_EVENT: SocialRealtimeEnvelope['event'] = 'social:season-started';

const roomsBySocket = new WeakMap<object, Map<string, RoomEntry>>();

function setStatus(entry: RoomEntry, status: LeagueSocialRoomStatus): void {
  entry.status = status;
  // Copy first: a listener may unsubscribe while being notified.
  [...entry.listeners].forEach((listener) => listener(status));
}

function clearJoinTimeout(entry: RoomEntry): void {
  if (entry.timeoutId !== null) clearTimeout(entry.timeoutId);
  entry.timeoutId = null;
}

function join(socket: LeagueSocialRoomSocket, leagueId: string, entry: RoomEntry): void {
  clearJoinTimeout(entry);
  const attempt = ++entry.attempt;
  setStatus(entry, 'joining');
  entry.timeoutId = setTimeout(() => {
    entry.timeoutId = null;
    if (entry.attempt === attempt) setStatus(entry, 'unavailable');
  }, LEAGUE_SOCIAL_JOIN_TIMEOUT_MS);
  socket.emit('social:join', { leagueId }, (acknowledgement: JoinAcknowledgement | undefined) => {
    // A late answer to an earlier join must not overwrite the current one.
    if (entry.attempt !== attempt || entry.listeners.size === 0) return;
    clearJoinTimeout(entry);
    if (acknowledgement?.ok === true) entry.seasonId = acknowledgement.seasonId ?? null;
    setStatus(entry, acknowledgement?.ok === true ? 'live' : 'refused');
  });
}

/** The season whose room the socket is in, or null when it is not known. */
export function leagueSocialRoomSeason(
  socket: LeagueSocialRoomSocket,
  leagueId: string
): string | null {
  return roomsBySocket.get(socket)?.get(leagueId)?.seasonId ?? null;
}

/**
 * Call with the season any server response names. A live room of another season is joined again; the
 * server picks the season, so an out-of-date response costs one extra join and cannot move the socket
 * back. A join already in flight is left alone: `live` makes its subscribers read the season again.
 */
export function followLeagueSocialSeason(
  socket: LeagueSocialRoomSocket,
  leagueId: string,
  seasonId: string
): void {
  const entry = roomsBySocket.get(socket)?.get(leagueId);
  if (entry?.status !== 'live' || entry.seasonId === null || entry.seasonId === seasonId) return;
  join(socket, leagueId, entry);
}

/**
 * Subscribes to the league's social room. The listener is called with the current status at once
 * and on every change; `live` is reported again after each reconnect, which is the cue to resync.
 * Returns the unsubscribe function.
 */
export function subscribeLeagueSocialRoom(
  socket: LeagueSocialRoomSocket,
  leagueId: string,
  listener: Listener
): () => void {
  let rooms = roomsBySocket.get(socket);
  if (!rooms) {
    rooms = new Map();
    roomsBySocket.set(socket, rooms);
  }

  let entry = rooms.get(leagueId);
  if (entry) {
    entry.listeners.add(listener);
    listener(entry.status);
  } else {
    const created: RoomEntry = {
      listeners: new Set([listener]),
      status: 'unavailable',
      seasonId: null,
      attempt: 0,
      timeoutId: null,
      handleConnect: () => join(socket, leagueId, created),
      handleDisconnect: () => {
        clearJoinTimeout(created);
        created.attempt += 1;
        setStatus(created, 'unavailable');
      },
      handleSeasonStarted: (value) => {
        const event = value as Partial<SocialRealtimeEnvelope> | undefined;
        if (event?.leagueId !== leagueId) return;
        const { seasonId } = (event.payload ?? {}) as { seasonId?: unknown };
        // Delivery can repeat. A join in flight may have read the ended season, so join again.
        if (created.status === 'live' && created.seasonId === seasonId) return;
        join(socket, leagueId, created);
      },
    };
    entry = created;
    rooms.set(leagueId, created);
    socket.on('connect', created.handleConnect);
    socket.on('disconnect', created.handleDisconnect);
    socket.on(SEASON_STARTED_EVENT, created.handleSeasonStarted);
    if (socket.connected) join(socket, leagueId, created);
    else listener(created.status);
  }

  const subscribed = entry;
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    subscribed.listeners.delete(listener);
    if (subscribed.listeners.size > 0) return;

    clearJoinTimeout(subscribed);
    subscribed.attempt += 1;
    socket.off('connect', subscribed.handleConnect);
    socket.off('disconnect', subscribed.handleDisconnect);
    socket.off(SEASON_STARTED_EVENT, subscribed.handleSeasonStarted);
    roomsBySocket.get(socket)?.delete(leagueId);
    socket.emit('social:leave', { leagueId });
  };
}
