import type { DraftPositionLimits } from '@/lib/draftSettings';
import { parseAflPositions } from '@/lib/players/positionChange';
import type { DraftPlayer, DraftPick, DraftSettings } from '@/types/draft';
import type { DraftLeftRailRosterSlot } from './DraftLeftRail';
import { filterResearchPlayers } from './playerResearchModel';

export interface UnifiedDraftRoomProps {
  draftId: string;
  userId: string;
}

export interface RosterSlotFillItem {
  key: string;
  label: string;
  filled: number;
  total: number;
}

export type QueueMutationFeedback =
  { kind: 'error'; message: string; retryQueue: string[] } | { kind: 'success'; message: string };

const STARTER_POSITION_ORDER = ['DEF', 'MID', 'RUC', 'FWD'] as const;

export function getPositiveInteger(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

function playerEligiblePositions(position: string | null | undefined): string[] {
  return parseAflPositions(position);
}

export function filterDraftPlayers(
  players: DraftPlayer[],
  query: string,
  positionFilter: string
): DraftPlayer[] {
  return filterResearchPlayers(players, { query, positionFilter });
}

function matchPicksToStarterSlots(
  eligibleByPick: ReadonlyArray<ReadonlySet<string>>,
  starterSlotIndices: readonly number[],
  slots: readonly DraftLeftRailRosterSlot[]
): Map<number, number> {
  const holder = new Array<number>(starterSlotIndices.length).fill(-1);
  const tryPlace = (pickIdx: number, seen: boolean[]): boolean => {
    const eligible = eligibleByPick[pickIdx];
    for (let s = 0; s < starterSlotIndices.length; s += 1) {
      if (seen[s]) continue;
      const slotPos = slots[starterSlotIndices[s]]?.position?.toUpperCase();
      if (!slotPos || !eligible?.has(slotPos)) continue;
      seen[s] = true;
      if (holder[s] === -1 || tryPlace(holder[s], seen)) {
        holder[s] = pickIdx;
        return true;
      }
    }
    return false;
  };

  for (let pickIdx = 0; pickIdx < eligibleByPick.length; pickIdx += 1) {
    tryPlace(pickIdx, new Array<boolean>(starterSlotIndices.length).fill(false));
  }

  const slotIndexByPick = new Map<number, number>();
  for (let s = 0; s < holder.length; s += 1) {
    if (holder[s] !== -1) {
      slotIndexByPick.set(holder[s], starterSlotIndices[s]);
    }
  }
  return slotIndexByPick;
}

export function buildRosterSlots({
  settings,
  positionLimits,
  picks,
  userMemberId,
  userId,
  fallbackRosterSize,
}: {
  settings?: Partial<DraftSettings> | null;
  positionLimits?: Partial<DraftPositionLimits> | null;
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
  const hasStartingLineup = Boolean(
    startingLineup && Object.values(startingLineup).some((count) => getPositiveInteger(count) > 0)
  );

  if (hasStartingLineup && startingLineup) {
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
  } else if (positionLimits) {
    for (const position of STARTER_POSITION_ORDER) {
      const slotCount = getPositiveInteger(positionLimits[position]);
      for (let index = 1; index <= slotCount; index += 1) {
        slots.push({
          id: `starter-${position}-${index}`,
          label: `${position} ${index}`,
          position,
        });
      }
    }
  }

  const benchSize =
    getPositiveInteger(settings?.benchSize) || getPositiveInteger(positionLimits?.BENCH);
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

  const assignedSlots: DraftLeftRailRosterSlot[] = slots.map((slot) => ({ ...slot }));
  const validPicks = userPicks.filter((pick) => Boolean(pick.player));
  const starterSlotIndices = assignedSlots
    .map((slot, index) => (slot.position ? index : -1))
    .filter((index) => index >= 0);
  const eligibleByPick = validPicks.map(
    (pick) => new Set(playerEligiblePositions(pick.player.position))
  );
  const starterAssignment = matchPicksToStarterSlots(
    eligibleByPick,
    starterSlotIndices,
    assignedSlots
  );

  validPicks.forEach((pick, pickIdx) => {
    const matchedStarterIndex = starterAssignment.get(pickIdx);
    if (matchedStarterIndex === undefined) return;
    const player = pick.player;
    assignedSlots[matchedStarterIndex] = {
      ...assignedSlots[matchedStarterIndex],
      player: {
        id: player.id,
        name: player.name,
        club: player.club,
        position: player.position,
      },
    };
  });

  // Spill any remaining picks into open bench/generic slots first, then any open slot as a last resort.
  validPicks.forEach((pick, pickIdx) => {
    if (starterAssignment.has(pickIdx)) return;
    const player = pick.player;
    const benchIndex = assignedSlots.findIndex((slot) => !slot.player && !slot.position);
    const targetIndex =
      benchIndex >= 0 ? benchIndex : assignedSlots.findIndex((slot) => !slot.player);

    if (targetIndex >= 0) {
      assignedSlots[targetIndex] = {
        ...assignedSlots[targetIndex],
        player: {
          id: player.id,
          name: player.name,
          club: player.club,
          position: player.position,
        },
      };
    }
  });

  return assignedSlots;
}

export function summarizeRosterSlotFill(
  rosterSlots: readonly DraftLeftRailRosterSlot[]
): RosterSlotFillItem[] {
  const buckets = new Map<string, RosterSlotFillItem>();

  for (const slot of rosterSlots) {
    const pos = slot.position?.trim().toUpperCase();
    const isBench = !pos && (slot.id.startsWith('bench-') || /^bench\b/i.test(slot.label));
    if (!pos && !isBench) continue;

    const key = pos ?? 'BENCH';
    const label = pos ?? 'Bench';
    const existing = buckets.get(key) ?? { key, label, filled: 0, total: 0 };
    existing.total += 1;
    if (slot.player) existing.filled += 1;
    buckets.set(key, existing);
  }

  return Array.from(buckets.values());
}

export function formatRosterSlotFillSummary(
  rosterSlots: readonly DraftLeftRailRosterSlot[]
): string | null {
  const summary = summarizeRosterSlotFill(rosterSlots);
  if (summary.length === 0) return null;
  return summary.map((item) => `${item.label} ${item.filled}/${item.total}`).join(' · ');
}
