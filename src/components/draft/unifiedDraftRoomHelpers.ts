import type { DraftPlayer, DraftPick, DraftSettings } from '@/types/draft';
import type { DraftLeftRailRosterSlot } from './DraftLeftRail';

export interface UnifiedDraftRoomProps {
  draftId: string;
  userId: string;
}

export type QueueMutationFeedback =
  { kind: 'error'; message: string; retryQueue: string[] } | { kind: 'success'; message: string };

export function getPositiveInteger(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

export function filterDraftPlayers(
  players: DraftPlayer[],
  query: string,
  positionFilter: string
): DraftPlayer[] {
  const normalizedQuery = query.toLowerCase();

  return players.filter((player) => {
    const matchesQuery =
      !normalizedQuery ||
      player.name.toLowerCase().includes(normalizedQuery) ||
      player.club.toLowerCase().includes(normalizedQuery) ||
      player.position.toLowerCase().includes(normalizedQuery);
    const matchesPosition = positionFilter === 'ALL' || player.position === positionFilter;

    return matchesQuery && matchesPosition;
  });
}

export function buildRosterSlots({
  settings,
  picks,
  userMemberId,
  userId,
  fallbackRosterSize,
}: {
  settings?: Partial<DraftSettings> | null;
  picks: DraftPick[];
  userMemberId: string;
  userId: string;
  fallbackRosterSize: number;
}): DraftLeftRailRosterSlot[] {
  const userPicks = picks
    .filter((pick) => {
      const pickMemberId = String(pick.member?.id ?? '');
      const pickUserId = String(pick.member?.userId ?? '');

      return (
        (userMemberId && pickMemberId === String(userMemberId)) ||
        (userId && pickUserId === String(userId))
      );
    })
    .sort((a, b) => a.overall - b.overall);

  const slots: DraftLeftRailRosterSlot[] = [];
  const startingLineup =
    settings?.startingLineup && typeof settings.startingLineup === 'object'
      ? settings.startingLineup
      : null;

  if (startingLineup) {
    Object.entries(startingLineup).forEach(([position, count]) => {
      const slotCount = getPositiveInteger(count);

      for (let index = 1; index <= slotCount; index += 1) {
        slots.push({
          id: `starter-${position}-${index}`,
          label: `${position} ${index}`,
          position,
        });
      }
    });
  }

  const benchSize = getPositiveInteger(settings?.benchSize);
  for (let index = 1; index <= benchSize; index += 1) {
    slots.push({
      id: `bench-${index}`,
      label: `Bench ${index}`,
    });
  }

  const minimumSlotCount = Math.max(userPicks.length, fallbackRosterSize);
  if (slots.length === 0) {
    for (let index = 1; index <= minimumSlotCount; index += 1) {
      slots.push({
        id: `roster-${index}`,
        label: `Roster ${index}`,
      });
    }
  }

  while (slots.length < userPicks.length) {
    const nextIndex = slots.length + 1;
    slots.push({
      id: `roster-${nextIndex}`,
      label: `Roster ${nextIndex}`,
    });
  }

  return slots.map((slot, index) => {
    const player = userPicks[index]?.player;

    if (!player) return slot;

    return {
      ...slot,
      player: {
        id: player.id,
        name: player.name,
        club: player.club,
        position: player.position,
      },
    };
  });
}
