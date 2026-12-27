'use client';

import { useState } from 'react';
import { moveItem } from '@/components/ui/SortableList';
import { fetchApi } from '@/lib/api';
import type { SavedDraftOrder } from '@/server/draft/draftOrderCommands';

import type { ExistingDraft } from '../draftManagerHelpers';
import type { DraftManagerState } from './useDraftManager';

/**
 * The order of a created draft, saved on every change. A move shows at once and the server draws a
 * random order; when a change is refused, the reason is shown and the league's order is read again.
 */
export function useExistingDraftOrder(manager: DraftManagerState, existingDraft: ExistingDraft) {
  const { league, setExistingDraft, setError, refreshDraftState } = manager;
  const [isSavingOrder, setIsSavingOrder] = useState(false);
  const [draftOrderRandomized, setDraftOrderRandomized] = useState(false);

  const save = async (change: { randomise: true } | { memberIds: string[] }) => {
    setIsSavingOrder(true);
    setDraftOrderRandomized(false);
    setError(null);
    try {
      const response = await fetchApi(`leagues/${league.id}/draft/order`, {
        method: 'PUT',
        body: JSON.stringify({ draftId: existingDraft.id, ...change }),
      });
      const savedOrder = response.data as SavedDraftOrder;
      const previousIds = existingDraft.order.map((team) => team.id).join(',');
      const nextIds = savedOrder.order.map((team) => team.id).join(',');
      setExistingDraft({
        ...existingDraft,
        ...savedOrder,
        ...(previousIds !== nextIds ? { pickOwnerships: [] } : {}),
      });
      setDraftOrderRandomized('randomise' in change);
    } catch (error) {
      await refreshDraftState();
      setError(error instanceof Error ? error.message : "The draft order wasn't saved. Try again.");
    } finally {
      setIsSavingOrder(false);
    }
  };

  return {
    isSavingOrder,
    draftOrderMembers: existingDraft.order,
    draftOrderRandomized,
    randomizeDraftOrder: () => {
      if (!isSavingOrder) void save({ randomise: true });
    },
    reorderDraftOrder: (from: number, to: number) => {
      if (isSavingOrder) return;
      const order = moveItem(existingDraft.order, from, to);
      setExistingDraft({ ...existingDraft, order });
      void save({ memberIds: order.map((team) => team.id) });
    },
  };
}
