import { useCallback } from 'react';

import { useConfirmDialog } from '@/components/ui/ConfirmDialog';

/** A player's note is stored on the watchlist, so taking off a player who has one asks first. */
export function useConfirmUnwatch() {
  const { confirm, dialog } = useConfirmDialog();
  const confirmUnwatch = useCallback(
    async (playerName: string, note: string | null | undefined): Promise<boolean> =>
      !note ||
      (await confirm({
        title: `Take ${playerName} off your watchlist?`,
        description: 'This also deletes your note.',
        confirmLabel: 'Take off watchlist',
        tone: 'danger',
      })),
    [confirm]
  );
  return { confirmUnwatch, confirmUnwatchDialog: dialog };
}
