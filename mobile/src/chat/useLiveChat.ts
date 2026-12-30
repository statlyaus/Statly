import { focusManager, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { useEffect, useEffectEvent, useState } from 'react';
import type { Socket } from 'socket.io-client';

import type { SocialRealtimeEnvelope } from '@/types/social';

import { useLiveSocket } from '~/lib/socket';

import { chatKeys } from './chatApi';

const POLL_MS = 10_000;
const JOIN_TIMEOUT_MS = 5_000;
const SEASON_STARTED = 'social:season-started';
const READ = 'social:read-state';
const EVENTS: SocialRealtimeEnvelope['event'][] = [
  'social:message',
  'social:post',
  'social:reply',
  'social:moderation',
  READ,
  SEASON_STARTED,
];

/**
 * The connection each league's room was joined on. The server allows few joins a minute, and pages
 * open over one another, so a room is joined once and left only when the connection closes.
 */
const joinedOn = new Map<string, string | undefined>();

async function join(socket: Socket, leagueId: string): Promise<boolean> {
  if (socket.id && joinedOn.get(leagueId) === socket.id) return true;
  const answer: { ok?: boolean } | null = await socket
    .timeout(JOIN_TIMEOUT_MS)
    .emitWithAck('social:join', { leagueId })
    .catch(() => null);
  if (answer?.ok !== true) return false;
  joinedOn.set(leagueId, socket.id);
  return true;
}

/**
 * Keeps a chat page current. An event only says that something changed: the page's own requests load
 * it. While events are not arriving, the page's `queries` are asked for again every ten seconds.
 */
export function useLiveChat(leagueId: string, queries: QueryKey[]): void {
  const queryClient = useQueryClient();
  const focused = useIsFocused();
  const { socket, status } = useLiveSocket(focused);
  const [live, setLive] = useState(false);

  const reloadAll = useEffectEvent(() => {
    void queryClient.invalidateQueries({ queryKey: chatKeys.all(leagueId) });
  });
  const reloadCounts = useEffectEvent(() => {
    void queryClient.invalidateQueries({ queryKey: chatKeys.summary(leagueId) });
    void queryClient.invalidateQueries({ queryKey: chatKeys.conversations(leagueId) });
  });
  const poll = useEffectEvent(() => {
    if (!focusManager.isFocused()) return;
    for (const queryKey of queries) void queryClient.invalidateQueries({ queryKey });
  });

  useEffect(() => {
    if (!focused || !socket || status !== 'connected') return;
    let current = true;
    const arrive = (joined: boolean) => {
      if (!current) return;
      setLive(joined);
      // Whatever happened before now was not announced to this page.
      if (joined) reloadAll();
    };

    const onEvent = (envelope?: Partial<SocialRealtimeEnvelope>) => {
      if (envelope?.leagueId !== leagueId) return;
      if (envelope.event === SEASON_STARTED) {
        joinedOn.delete(leagueId);
        void join(socket, leagueId).then(arrive);
      }
      // Someone read something, often this coach just now. That changes the counts, not the messages.
      if (envelope.event === READ) reloadCounts();
      else reloadAll();
    };
    EVENTS.forEach((event) => socket.on(event, onEvent));
    void join(socket, leagueId).then(arrive);
    return () => {
      current = false;
      setLive(false);
      EVENTS.forEach((event) => socket.off(event, onEvent));
    };
  }, [focused, socket, status, leagueId]);

  useEffect(() => {
    if (!focused || live) return;
    const timer = setInterval(() => poll(), POLL_MS);
    return () => clearInterval(timer);
  }, [focused, live]);
}
