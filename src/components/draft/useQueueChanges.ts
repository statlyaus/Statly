import { useCallback, useRef, useState } from 'react';

export type QueueChange = (queue: string[]) => string[];

const applyChanges = (queue: string[], changes: QueueChange[]) =>
  changes.reduce((current, change) => change(current), queue);

/**
 * Shows each queue change straight away and saves one request at a time, so a change made during a
 * save goes out in the next one. Changes are replayed on the list the server returned, which keeps a
 * player queued on another device. A failed save takes back every change not saved yet, and `retry`
 * makes them again.
 */
export function useQueueChanges(
  savedQueue: string[],
  save: (queue: string[], basePlayerIds: string[]) => Promise<string[]>
) {
  const [unsavedQueue, setUnsavedQueue] = useState<string[] | null>(null);
  const latestRef = useRef({ savedQueue, save });
  latestRef.current = { savedQueue, save };
  const shownRef = useRef<string[] | null>(null);
  const waitingRef = useRef<QueueChange[]>([]);
  const failedRef = useRef<QueueChange[]>([]);
  const savingRef = useRef<Promise<boolean> | null>(null);

  const show = useCallback((queue: string[] | null) => {
    shownRef.current = queue;
    setUnsavedQueue(queue);
  }, []);

  const saveWaiting = useCallback(async (): Promise<boolean> => {
    let saved = latestRef.current.savedQueue;
    let sending: QueueChange[] = [];
    try {
      while (waitingRef.current.length > 0) {
        sending = waitingRef.current.splice(0);
        saved = await latestRef.current.save(applyChanges(saved, sending), saved);
        show(applyChanges(saved, waitingRef.current));
      }
      failedRef.current = [];
      return true;
    } catch {
      failedRef.current = [...sending, ...waitingRef.current.splice(0)];
      return false;
    } finally {
      savingRef.current = null;
      show(null);
    }
  }, [show]);

  const changeQueue = useCallback(
    (change: QueueChange): Promise<boolean> => {
      waitingRef.current.push(change);
      show(change(shownRef.current ?? latestRef.current.savedQueue));
      savingRef.current ??= saveWaiting();
      return savingRef.current;
    },
    [saveWaiting, show]
  );

  const togglePlayer = useCallback(
    (playerId: string): Promise<boolean> => {
      // Decided by what the button showed when it was pressed, not by the list it is replayed on.
      const isQueued = (shownRef.current ?? latestRef.current.savedQueue).includes(playerId);
      return changeQueue((queue) => {
        const others = queue.filter((id) => id !== playerId);
        if (isQueued) return others;
        return others.length < queue.length ? queue : [...queue, playerId];
      });
    },
    [changeQueue]
  );

  const retry = useCallback((): Promise<boolean> => {
    const failed = failedRef.current;
    return changeQueue((queue) => applyChanges(queue, failed));
  }, [changeQueue]);

  return {
    queue: unsavedQueue ?? savedQueue,
    isSaving: unsavedQueue !== null,
    changeQueue,
    togglePlayer,
    retry,
  };
}
