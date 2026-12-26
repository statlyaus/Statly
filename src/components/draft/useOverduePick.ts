import { useState } from 'react';

/**
 * The commissioner's "Make the pick now" button: its busy state and a refusal's message, which is
 * kept with its pick so it never shows under a later overdue pick.
 */
export function useOverduePick(currentPick: number, onMakeOverduePick?: () => Promise<void>) {
  const [pending, setPending] = useState(false);
  const [refusal, setRefusal] = useState<{ pick: number; message: string }>();

  const makeOverduePick = async () => {
    if (!onMakeOverduePick) return;
    setPending(true);
    setRefusal(undefined);
    try {
      await onMakeOverduePick();
    } catch (error) {
      setRefusal({
        pick: currentPick,
        message: error instanceof Error ? error.message : 'The pick could not be made.',
      });
    } finally {
      setPending(false);
    }
  };

  return {
    pending,
    error: refusal?.pick === currentPick ? refusal.message : null,
    makeOverduePick,
  };
}
