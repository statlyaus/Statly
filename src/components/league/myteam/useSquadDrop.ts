'use client';

import { useState } from 'react';
import { formatRefusal } from '@/components/league/bloodsucker/bloodsuckerDisplay';
import { readRefusal } from '@/lib/readRefusal';
import type { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import type { SquadPlayer } from './myTeamHelpers';

/** Drops a squad player after confirmation and reports what the server did, refusal code included. */
export function useSquadDrop({
  leagueId,
  currentUserId,
  confirm,
  onDropped,
}: {
  leagueId: string;
  currentUserId?: string;
  confirm: ReturnType<typeof useConfirmDialog>['confirm'];
  onDropped: () => void;
}) {
  const [actionMessage, setActionMessage] = useState<{
    tone: 'done' | 'refused';
    text: string;
  } | null>(null);

  async function handleDrop(player: SquadPlayer) {
    if (!currentUserId) return;
    const confirmed = await confirm({
      title: `Drop ${player.name}?`,
      description: 'They go on waivers and leave your squad straight away.',
      confirmLabel: 'Drop player',
      tone: 'danger',
    });
    if (!confirmed) return;
    setActionMessage(null);
    try {
      const response = await authenticatedFetch(
        `/api/leagues/${encodeURIComponent(leagueId)}/actions/${encodeURIComponent(currentUserId)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            actionType: 'DROP_PLAYER',
            details: { playerId: player.playerId },
          }),
        },
        currentUserId
      );
      if (!response.ok) {
        // NFR-5: a refused drop keeps its code (BITE_PENDING, BLOODSUCKER_WINDOW_OPEN, ...).
        const refusal = readRefusal(
          await response.json().catch(() => null),
          response.status,
          'The server did not say why.'
        );
        setActionMessage({ tone: 'refused', text: `Not dropped. ${formatRefusal(refusal)}` });
        return;
      }
      setActionMessage({ tone: 'done', text: `${player.name} dropped.` });
      onDropped();
    } catch {
      setActionMessage({
        tone: 'refused',
        text: formatRefusal({
          code: 'NETWORK_ERROR',
          message: 'Refresh to see whether the drop saved.',
        }),
      });
    }
  }

  return { actionMessage, handleDrop };
}
