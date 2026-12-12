import { useMemo } from 'react';
import { autoFillLineup, scorePlayersByStats } from '@/lib/leagues/lineupAutoFill';
import type { LineupAssignment, LineupFieldSpot } from '../matchups/lineupBuilderTypes';
import { hasGameStarted } from './myTeamLineup';

import type { MyTeamData } from './myTeamHelpers';

/** The lineup auto-fill would make, and the position spots no bench player can fill. */
export function useLineupAutoFill({
  data,
  editable,
  assignments,
  spots,
  now,
}: {
  data: MyTeamData | null;
  editable: boolean;
  assignments: LineupAssignment[];
  spots: LineupFieldSpot[];
  now: Date;
}) {
  const filled = useMemo(() => {
    if (!data || !editable) return null;
    const scores = data.playerStats
      ? scorePlayersByStats(data.playerStats.columns, data.playerStats.playersById)
      : new Map<string, number>();
    return autoFillLineup({
      assignments,
      spots,
      players: data.rosterPlayers.map((player) => ({
        playerId: player.playerId,
        position: player.position,
        available: !player.bye && !player.injury?.blocksSelection && !hasGameStarted(player, now),
        score: scores.get(player.playerId) ?? 0,
      })),
    }) as LineupAssignment[];
  }, [assignments, data, editable, now, spots]);
  const canFill = Boolean(filled && filled.length > assignments.length);
  // Position spots no fit bench player can fill (e.g. no ruck in the squad).
  const unfillableSlots = [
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

  return { filled, canFill, unfillableSlots };
}
