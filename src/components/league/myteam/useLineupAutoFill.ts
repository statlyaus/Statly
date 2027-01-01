import { useMemo } from 'react';
import {
  autoFillLineup,
  replaceUnavailable,
  scorePlayersByStats,
} from '@/lib/leagues/lineupAutoFill';
import type { LineupAssignment, LineupFieldSpot } from '../matchups/lineupBuilderTypes';
import { hasGameStarted } from './myTeamLineup';

import { serialize, type MyTeamData } from './myTeamHelpers';

/**
 * The lineups "Fill empty spots" and "Replace bye and injured" would make, and the position spots no
 * bench player can fill.
 */
export function useLineupAutoFill({
  data,
  editable,
  assignments,
  spots,
  now,
  isPlayerLocked,
}: {
  data: MyTeamData | null;
  editable: boolean;
  assignments: LineupAssignment[];
  spots: LineupFieldSpot[];
  now: Date;
  isPlayerLocked: (playerId: string) => boolean;
}) {
  const players = useMemo(() => {
    if (!data || !editable) return null;
    const scores = data.playerStats
      ? scorePlayersByStats(data.playerStats.columns, data.playerStats.playersById)
      : new Map<string, number>();
    return data.rosterPlayers.map((player) => ({
      playerId: player.playerId,
      position: player.position,
      available: !player.bye && !player.injury?.blocksSelection && !hasGameStarted(player, now),
      score: scores.get(player.playerId) ?? 0,
    }));
  }, [data, editable, now]);
  const filled = useMemo(
    () => players && (autoFillLineup({ assignments, spots, players }) as LineupAssignment[]),
    [assignments, players, spots]
  );
  const replaced = useMemo(() => {
    if (!players) return null;
    const next = replaceUnavailable({
      assignments,
      players,
      isLocked: isPlayerLocked,
    }) as LineupAssignment[];
    return serialize(next) === serialize(assignments) ? null : next;
  }, [assignments, isPlayerLocked, players]);
  const canFill = Boolean(filled && filled.length > assignments.length);
  // Position spots no fit bench player can fill (e.g. no ruck in the squad).
  const noFitSlots = [
    ...new Set(
      spots
        .filter((spot) => spot.slot !== 'UTIL' && spot.slot !== 'INTERCHANGE')
        .filter(
          (spot) =>
            !(filled ?? assignments).some(
              (entry) => entry.slot === spot.slot && entry.slotIndex === spot.slotIndex
            )
        )
        .map((spot) => spot.slot)
    ),
  ];

  return { filled, canFill, replaced, noFitSlots };
}
