'use client';

import { useCallback, useState } from 'react';

import type { useDraft } from '@/contexts/DraftContext';
import type { DraftPlayer } from '@/types/draft';

import type { QueueMutationFeedback } from './unifiedDraftRoomHelpers';
import { useQueueChanges } from './useQueueChanges';

/**
 * The draft room's queue: each change shows at once and saves in turn. A failed save can be tried
 * again, and the announcement feeds the room's live region.
 */
export function useDraftQueueActions({
  updateQueue,
  queue: savedQueue,
}: {
  updateQueue: ReturnType<typeof useDraft>['updateQueue'];
  queue: string[];
}) {
  const { queue, isSaving, changeQueue, togglePlayer, retry } = useQueueChanges(
    savedQueue,
    updateQueue
  );
  const [queueMutationFeedback, setQueueMutationFeedback] = useState<QueueMutationFeedback | null>(
    null
  );
  const [queueAnnouncement, setQueueAnnouncement] = useState('');

  const report = useCallback(
    async (saving: Promise<boolean>, options: { retry?: boolean } = {}): Promise<boolean> => {
      setQueueAnnouncement('Saving queue…');
      if (!options.retry) setQueueMutationFeedback(null);

      const saved = await saving;
      setQueueAnnouncement(saved ? 'Queue saved.' : '');
      if (!saved) {
        setQueueMutationFeedback({
          kind: 'error',
          message:
            'Your queue could not be saved. The draft is still live; review the current queue and retry.',
        });
      } else {
        setQueueMutationFeedback(
          options.retry ? { kind: 'success', message: 'Queue saved.' } : null
        );
      }
      return saved;
    },
    []
  );

  const handleToggleQueue = useCallback(
    (player: DraftPlayer) => void report(togglePlayer(player.id)),
    [report, togglePlayer]
  );

  const handleQueueUpdate = useCallback(
    (nextQueue: string[]): Promise<boolean> => report(changeQueue(() => nextQueue)),
    [changeQueue, report]
  );

  const handleRetryQueueUpdate = useCallback(
    () => report(retry(), { retry: true }),
    [report, retry]
  );

  const dismissQueueFeedback = useCallback(() => {
    setQueueMutationFeedback(null);
    setQueueAnnouncement('');
  }, []);

  return {
    queuePlayerIds: queue,
    isQueueMutationPending: isSaving,
    queueMutationFeedback,
    queueAnnouncement,
    handleToggleQueue,
    handleQueueUpdate,
    handleRetryQueueUpdate,
    dismissQueueFeedback,
  };
}
