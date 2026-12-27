import { onlineManager, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Haptics from 'expo-haptics';
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react';
import { AccessibilityInfo } from 'react-native';

import { isDraftBoardStale } from '@/lib/draftBoardFreshness';

import { useAuth } from '~/auth/AuthProvider';
import { homeQueryKey } from '~/league/LeagueProvider';
import { useLiveSocket } from '~/lib/socket';
import { confirmHaptic } from '~/ui/Button';

import {
  draftKeys,
  loadBoard,
  loadPlayers,
  loadQueue,
  loadRoom,
  makePick,
  saveQueue,
} from './draftApi';
import {
  applyDraftEvent,
  clockMilestone,
  clockPhase,
  secondsLeft,
  spokenClock,
  type DraftBoard,
} from './draftModel';
import type { DraftedPlayer, DraftEvent, DraftJoinAnswer, DraftQueueItem } from './draftTypes';

const POLL_LIVE = 15_000;
/** As the site does, whenever live updates cannot be relied on. */
const POLL_CATCHING_UP = 5_000;

const everyMoment = (listener: () => void) => {
  const timer = setInterval(listener, 250);
  return () => clearInterval(timer);
};

/** Something read off the phone's clock. Draws again only when the answer changes. */
export function useTimed<T extends string | number | boolean>(read: () => T): T {
  return useSyncExternalStore(everyMoment, read);
}

/** Seconds on the pick clock, below zero once it has run out. */
export function useSecondsLeft({ clock, clockOffset }: DraftBoard): number {
  return useTimed(() => secondsLeft(clock, clockOffset, Date.now()));
}

/**
 * The draft as the server has it. HTTP answers are the truth; numbered socket events move the board
 * on between them, and any gap, rejoin or silence loads it again
 * (docs/architecture/realtime.md, "Draft protocol v2").
 */
export function useDraft(draftId: string) {
  const client = useQueryClient();
  const { user } = useAuth();
  const [joined, setJoined] = useState(false);
  const [removed, setRemoved] = useState(false);
  /** The newest event heard of, which the board on screen may not have yet. */
  const [heard, setHeard] = useState(0);

  const room = useQuery({
    queryKey: draftKeys.room(draftId),
    queryFn: ({ signal }) => loadRoom(draftId, signal),
    // Joining and leaving a league before its draft sends no event.
    refetchInterval: ({ state }) => (state.data?.status === 'SCHEDULED' ? POLL_LIVE : false),
  });
  const board = useQuery({
    queryKey: draftKeys.board(draftId),
    queryFn: ({ signal }) => loadBoard(client, draftId, signal),
    staleTime: 0,
    refetchInterval: ({ state: { data } }) => {
      if (!data || data.status === 'COMPLETED') return false;
      const waitingForPick =
        clockPhase(data.clock, secondsLeft(data.clock, data.clockOffset, Date.now())) ===
        'finalising';
      return joined && heard <= data.sequence && !waitingForPick ? POLL_LIVE : POLL_CATCHING_UP;
    },
  });

  // A pick that leaves the board was undone, and that player may be missing from the loaded pool.
  const picks = board.data?.picks;
  const lastPicks = useRef(picks);
  useEffect(() => {
    if (!picks) return;
    const onBoard = new Set(picks.map((pick) => pick.id));
    if (lastPicks.current?.some((pick) => !onBoard.has(pick.id))) {
      void client.invalidateQueries({ queryKey: draftKeys.players(draftId) });
    }
    lastPicks.current = picks;
  }, [client, draftId, picks]);

  const status = board.data?.status ?? room.data?.status;
  const running = status !== undefined && status !== 'COMPLETED' && !removed;
  const { socket, status: connection } = useLiveSocket(running);

  const reload = useEffectEvent((what: 'board' | 'board and queue') => {
    void client.invalidateQueries({ queryKey: draftKeys.board(draftId) });
    if (what === 'board and queue') {
      void client.invalidateQueries({ queryKey: draftKeys.queue(draftId) });
    }
  });
  const receive = useEffectEvent((event: DraftEvent) => {
    if (event.draftId !== draftId) return;
    setHeard((newest) => Math.max(newest, event.sequence));
    const shown = client.getQueryData<DraftBoard>(draftKeys.board(draftId));
    const next = shown ? applyDraftEvent(shown, event, Date.now()) : null;
    if (next) client.setQueryData(draftKeys.board(draftId), next);
    else reload('board');
  });

  useEffect(() => {
    if (!socket || connection !== 'connected' || !running) return;
    let left = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let generation = 0;
    const join = () => {
      generation = nextGeneration();
      socket
        .timeout(8000)
        .emit(
          'draft:join:v2',
          { draftId, generation },
          (late: unknown, answer?: DraftJoinAnswer) => {
            if (left) return;
            if (!late && answer?.ok) {
              setJoined(true);
              // Anything saved before the join sent no event here.
              reload('board and queue');
            } else if (late || !answer || answer.ok || answer.retryable) {
              retry = setTimeout(join, 2000);
            }
          }
        );
    };
    const onRemoved = (event: { draftId?: string }) => {
      if (event?.draftId === draftId) setRemoved(true);
    };
    socket.on('draft:event:v2', receive);
    socket.on('league:membership-removed', onRemoved);
    join();
    return () => {
      left = true;
      clearTimeout(retry);
      socket.off('draft:event:v2', receive);
      socket.off('league:membership-removed', onRemoved);
      if (socket.connected) socket.emit('draft:leave:v2', { draftId, generation });
      setJoined(false);
    };
  }, [socket, connection, running, draftId]);

  // Starting and finishing set the order, the pick total and what every other page shows.
  const known = room.data?.status;
  useEffect(() => {
    if (!status || !known || status === known) return;
    void client.invalidateQueries({ queryKey: draftKeys.room(draftId) });
    void client.invalidateQueries({ queryKey: homeQueryKey(user?.uid) });
  }, [client, draftId, known, status, user?.uid]);

  const online = useSyncExternalStore(
    (listener) => onlineManager.subscribe(listener),
    () => onlineManager.isOnline()
  );
  const behind = board.data !== undefined && heard > board.data.sequence;
  const stale =
    useStale(running, joined, board.dataUpdatedAt) || behind || !online || board.isError;

  return { room, board, status, removed, connection, stale };
}

let generations = 0;
const nextGeneration = () => (generations += 1);

function useStale(running: boolean, joined: boolean, lastPersistedSyncAt: number): boolean {
  return useTimed(
    () =>
      running &&
      isDraftBoardStale(
        { status: joined ? 'connected' : 'disconnected', lastPersistedSyncAt },
        Date.now(),
        POLL_CATCHING_UP
      )
  );
}

export function useDraftPlayers(draftId: string, enabled: boolean) {
  return useQuery({
    queryKey: draftKeys.players(draftId),
    queryFn: ({ signal }) => loadPlayers(draftId, signal),
    // The board says who is gone, so the pool itself only needs loading once a draft.
    staleTime: 30 * 60_000,
    enabled,
  });
}

/**
 * Your private queue. Changes show at once and save one after another, each as the whole list; a
 * refused one goes back to what the server holds.
 */
export function useDraftQueue(draftId: string, enabled: boolean) {
  const client = useQueryClient();
  const queryKey = draftKeys.queue(draftId);
  /** What the server last gave this phone, or took from it. */
  const savedIds = useRef<string[] | null>(null);
  const query = useQuery({
    queryKey,
    queryFn: async ({ signal }) => {
      const queue = await loadQueue(draftId, signal);
      savedIds.current = queue.map((item) => item.playerId);
      return queue;
    },
    enabled,
  });
  const save = useMutation({
    mutationKey: queryKey,
    scope: { id: queryKey.join() },
    mutationFn: async ({ next, shown }: { next: DraftQueueItem[]; shown: DraftQueueItem[] }) => {
      const ids = next.map((item) => item.playerId);
      // Not what was on screen: after a refused save that holds players the server never got.
      savedIds.current ??= shown.map((item) => item.playerId);
      await saveQueue(draftId, ids, savedIds.current);
      savedIds.current = ids;
    },
    onMutate: async ({ next }) => {
      await client.cancelQueries({ queryKey });
      client.setQueryData(queryKey, next);
    },
    onSettled: () => {
      if (client.isMutating({ mutationKey: queryKey }) === 1) {
        return client.invalidateQueries({ queryKey });
      }
    },
  });
  const change = (edit: (queue: DraftQueueItem[]) => DraftQueueItem[]) => {
    const shown = client.getQueryData<DraftQueueItem[]>(queryKey);
    if (shown) save.mutate({ next: edit(shown), shown });
  };
  return {
    query,
    error: save.error,
    add: (player: DraftedPlayer) =>
      change((queue) =>
        queue.some((item) => item.playerId === player.id)
          ? queue
          : [...queue, { playerId: player.id, rank: queue.length + 1, player }]
      ),
    remove: (playerId: string) =>
      change((queue) => queue.filter((item) => item.playerId !== playerId)),
    replace: (queue: DraftQueueItem[]) => change(() => queue),
  };
}

export function useMakePick(draftId: string) {
  const client = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: ({ player, overall }: { player: DraftedPlayer; overall: number }) =>
      makePick(draftId, player.id, overall),
    onSuccess: confirmHaptic,
    // Saved, refused or unanswered, the board is read back before another pick can be sent.
    onSettled: async () => {
      void client.invalidateQueries({ queryKey: draftKeys.queue(draftId) });
      void client.invalidateQueries({ queryKey: homeQueryKey(user?.uid) });
      await client.invalidateQueries({ queryKey: draftKeys.board(draftId) });
    },
  });
}

/** Feels and says that your turn has begun, then the time left at 30, 10 and 0 seconds. */
export function useTurnAlerts(board: DraftBoard, yourTurn: boolean): void {
  const seconds = useSecondsLeft(board);
  const said = useRef<{ pick: number; seconds: number } | null>(null);
  const pick = yourTurn ? board.currentPick : null;

  useEffect(() => {
    const last = said.current;
    said.current = pick === null ? null : { pick, seconds };
    if (pick === null) return;
    if (last?.pick === pick) {
      const words = clockMilestone(last.seconds, seconds);
      if (words) AccessibilityInfo.announceForAccessibility(words);
      return;
    }
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined);
    AccessibilityInfo.announceForAccessibility(
      `Your pick, number ${pick}. ${spokenClock(Math.max(seconds, 0))} left.`
    );
  }, [pick, seconds]);
}
