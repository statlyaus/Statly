import 'server-only';

import { getTeamName } from '@/lib/teamLogos';

import type { RawRoundMatch } from './liveStatsAdapter';
import { clubKey, type NoLosersGameState, type NoLosersStripGame } from './noLosersScreens';

/**
 * A lineup player's AFL game in the matchup's round. Points come only from a stored final result:
 * Footywire has no in-game score, so a game in progress has none.
 */
export type PlayerGame =
  | { state: 'BYE' }
  | {
      state: NoLosersGameState;
      opponent: string;
      points: number | null;
      opponentPoints: number | null;
      startsAt: string | null;
    };

/** Each club's game this round, by `clubKey`. A club in neither the games nor the byes is absent. */
export function gamesByClub(
  games: readonly NoLosersStripGame[],
  matches: readonly RawRoundMatch[]
): Map<string, PlayerGame> {
  const byClub = new Map<string, PlayerGame>();
  for (const match of matches) {
    if (!Array.isArray(match.confirmed_bye_teams)) continue;
    for (const club of match.confirmed_bye_teams) {
      const key = typeof club === 'string' ? clubKey(club) : null;
      if (key) byClub.set(key, { state: 'BYE' });
    }
  }
  for (const game of games) {
    const { state, startsAt, homeClub, awayClub, homePoints, awayPoints } = game;
    const homeKey = clubKey(homeClub);
    const awayKey = clubKey(awayClub);
    if (homeKey)
      byClub.set(homeKey, {
        state,
        opponent: awayClub,
        points: homePoints,
        opponentPoints: awayPoints,
        startsAt,
      });
    if (awayKey)
      byClub.set(awayKey, {
        state,
        opponent: homeClub,
        points: awayPoints,
        opponentPoints: homePoints,
        startsAt,
      });
  }
  return byClub;
}

/** The club and game fields of a lineup player's row; empty when his club is not known. */
export function playerGameFields(
  club: string | null | undefined,
  games: ReadonlyMap<string, PlayerGame> | undefined
): { club?: string; game?: PlayerGame } {
  const key = clubKey(club);
  if (!key || !club) return {};
  const game = games?.get(key);
  return { club: getTeamName(club.trim()), ...(game ? { game } : {}) };
}
