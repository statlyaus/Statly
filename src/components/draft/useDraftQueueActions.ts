'use client';

import { useCallback, useRef, useState } from 'react';

import type { useDraft } from '@/contexts/DraftContext';
import type { DraftPlayer } from '@/types/draft';

import type { QueueMutationFeedback } from './unifiedDraftRoomHelpers';

/**
 * Saves the manager's draft queue one change at a time. A failed save keeps the queue it tried to
 * save so the manager can retry, and the announcement feeds the room's live region.
 */
export function useDraftQueueActions({
  updateQueue,
  queue,
  playersList,
}: {
  updateQueue: ReturnType<typeof useDraft>['updateQueue'];
  queue: string[] | undefined;
  playersList: DraftPlayer[];
}) {
  const [isQueueMutationPending, setIsQueueMutationPending] = useState(false);
  const [queueMutationFeedback, setQueueMutationFeedback] = useState<QueueMutationFeedback | null>(
    null
  );
  const [queueAnnouncement, setQueueAnnouncement] = useState('');
  const queueMutationInFlightRef = useRef(false);

  const commitQueue = useCallback(
    async (queue: string[], options: { retry?: boolean } = {}): Promise<boolean> => {
      if (queueMutationInFlightRef.current) return false;

      queueMutationInFlightRef.current = true;
      setIsQueueMutationPending(true);
      setQueueAnnouncement('Saving queue…');
      if (!options.retry) setQueueMutationFeedback(null);

      try {
        await updateQueue(queue);
        setQueueAnnouncement('Queue saved.');
        setQueueMutationFeedback(
          options.retry ? { kind: 'success', message: 'Queue saved.' } : null
        );
        return true;
      } catch {
        setQueueAnnouncement('');
        setQueueMutationFeedback({
          kind: 'error',
          message:
            'Your queue could not be saved. The draft is still live; review the current queue and retry.',
          retryQueue: [...queue],
        });
        return false;
      } finally {
        queueMutationInFlightRef.current = false;
        setIsQueueMutationPending(false);
      }
    },
    [updateQueue]
  );

  const handleAddToQueue = useCallback(
    (player: DraftPlayer) => {
      const nextQueue = Array.isArray(queue) ? queue : [];
      if (nextQueue.includes(player.id)) return;

      void commitQueue([...nextQueue, player.id]);
    },
    [commitQueue, queue]
  );

  const handleAddWatchlistPlayerToQueue = useCallback(
    async (player: { id: string }) => {
      const draftPlayer = playersList.find((entry) => String(entry.id) === String(player.id));
      if (!draftPlayer) return;
      await handleAddToQueue(draftPlayer);
    },
    [handleAddToQueue, playersList]
  );

  // Handle queue update
  const handleQueueUpdate = useCallback(
    async (queue: string[]): Promise<boolean> => {
      return commitQueue(queue);
    },
    [commitQueue]
  );

  const handleRetryQueueUpdate = useCallback(async () => {
    if (queueMutationFeedback?.kind !== 'error') return;
    await commitQueue(queueMutationFeedback.retryQueue, { retry: true });
  }, [commitQueue, queueMutationFeedback]);

  const dismissQueueFeedback = useCallback(() => {
    setQueueMutationFeedback(null);
    setQueueAnnouncement('');
  }, []);

  return {
    isQueueMutationPending,
    queueMutationFeedback,
    queueAnnouncement,
    handleAddToQueue,
    handleAddWatchlistPlayerToQueue,
    handleQueueUpdate,
    handleRetryQueueUpdate,
    dismissQueueFeedback,
  };
}
