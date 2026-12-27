import { assignRosterSpots } from '@/lib/draft/autoPickRosterFit';
import { POSITION_LIMIT_KEYS, type DraftPositionLimits } from '@/lib/draftSettings';
import type { DraftPlayer } from '@/types/draft';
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

export function filterDraftPlayers(
  players: DraftPlayer[],
  query: string,
  positionFilter: string
): DraftPlayer[] {
  return filterResearchPlayers(players, { query, positionFilter });
}

/** The team's roster spots in order, each with the player it holds; plain slots until limits load. */
export function buildRosterSlots({
  positionLimits,
  players,
  fallbackRosterSize,
}: {
  positionLimits: DraftPositionLimits | null | undefined;
  players: DraftPlayer[];
  fallbackRosterSize: number;
}): DraftLeftRailRosterSlot[] {
  const slots: DraftLeftRailRosterSlot[] = [];
  let unplaced = players;

  if (positionLimits) {
    const { assignments } = assignRosterSpots(
      positionLimits,
      players.map((player) => player.position)
    );
    unplaced = players.filter((_, index) => assignments[index] === null);

    for (const spot of POSITION_LIMIT_KEYS) {
      const holders = players.filter((_, index) => assignments[index] === spot);
      for (let index = 0; index < positionLimits[spot]; index += 1) {
        slots.push({
          ...(spot === 'BENCH'
            ? { id: `bench-${index + 1}`, label: `Bench ${index + 1}` }
            : {
                id: `starter-${spot}-${index + 1}`,
                label: `${spot} ${index + 1}`,
                position: spot,
              }),
          ...(holders[index] && { player: holders[index] }),
        });
      }
    }
  }

  // Players the limits have no room for keep a slot of their own, so no pick goes missing.
  const plainSlots = positionLimits
    ? unplaced.length
    : Math.max(unplaced.length, fallbackRosterSize);
  for (let index = 0; index < plainSlots; index += 1) {
    const number = slots.length + 1;
    slots.push({
      id: `roster-${number}`,
      label: `Roster ${number}`,
      ...(unplaced[index] && { player: unplaced[index] }),
    });
  }

  return slots;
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
