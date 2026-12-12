'use client';

import { useEffect, useState } from 'react';
import { moveItem } from '@/components/ui/SortableList';
import type { DraftPickOrderMode } from '@/lib/draftSettings';
import type { LeagueMember } from '@/types/leagues';

import { shuffleMembers } from '../draftManagerHelpers';

/**
 * The commissioner's draft order. It follows the member list, and randomising or moving a team
 * switches the league's pick order to random or manual through `onPickOrderChange`.
 */
export function useDraftOrder(
  members: LeagueMember[],
  onPickOrderChange: (pickOrder: DraftPickOrderMode) => void
) {
  const [draftOrderMemberIds, setDraftOrderMemberIds] = useState<string[]>(() =>
    members.map((member) => member.id)
  );
  const [draftOrderRandomized, setDraftOrderRandomized] = useState(false);

  const draftOrderMembers = draftOrderMemberIds
    .map((memberId) => members.find((member) => member.id === memberId))
    .filter((member): member is LeagueMember => Boolean(member));

  useEffect(() => {
    setDraftOrderMemberIds((current) => {
      const activeIds = new Set(members.map((member) => member.id));
      const retained = current.filter((memberId) => activeIds.has(memberId));
      const missing = members
        .map((member) => member.id)
        .filter((memberId) => !retained.includes(memberId));
      return [...retained, ...missing];
    });
    setDraftOrderRandomized(false);
  }, [members]);

  const randomizeDraftOrder = () => {
    setDraftOrderMemberIds((current) =>
      shuffleMembers(
        current
          .map((memberId) => members.find((member) => member.id === memberId))
          .filter((member): member is LeagueMember => Boolean(member))
      ).map((member) => member.id)
    );
    setDraftOrderRandomized(true);
    onPickOrderChange('random');
  };

  /** Moves the team at `from` to `to` (a drag or an up/down press) and makes the order manual. */
  const reorderDraftOrder = (from: number, to: number) => {
    onPickOrderChange('manual');
    setDraftOrderRandomized(false);
    setDraftOrderMemberIds((current) => moveItem(current, from, to));
  };

  return { draftOrderMembers, draftOrderRandomized, randomizeDraftOrder, reorderDraftOrder };
}
