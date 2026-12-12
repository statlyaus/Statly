'use client';

import { useEffect, useState } from 'react';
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

  const moveDraftOrderMember = (memberId: string, direction: -1 | 1) => {
    onPickOrderChange('manual');
    setDraftOrderRandomized(false);
    setDraftOrderMemberIds((current) => {
      const fromIndex = current.indexOf(memberId);
      const toIndex = fromIndex + direction;
      if (fromIndex < 0 || toIndex < 0 || toIndex >= current.length) {
        return current;
      }
      const next = [...current];
      [next[fromIndex], next[toIndex]] = [next[toIndex], next[fromIndex]];
      return next;
    });
  };

  return { draftOrderMembers, draftOrderRandomized, randomizeDraftOrder, moveDraftOrderMember };
}
