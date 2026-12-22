import type { Prisma, PrismaClient } from '@prisma/client';

import { ACTIVE_SEASON_DRAFT, activeSeasonDraftOf } from '@/server/draft/activeSeasonDraft';

import { activeSeasonIdOf, currentFixtureRoundWhere, REOPENED_MATCHUP } from './activeSeason';
import { FINAL_ROUND_STAT_CORRECTION_WINDOW_DAYS } from './finalRoundStatCorrections';
import { defaultLeagueSeasonYear } from './seasonYear';

// When a league may start its next season. The command (startNextSeason.ts) and the commissioner
// page both ask here, so the page never offers a rollover the command refuses.

const DAY_MS = 24 * 60 * 60 * 1000;

export interface SeasonRolloverBlock {
  code: 'SEASON_NOT_COMPLETE' | 'DRAFT_NOT_COMPLETE' | 'STAT_CORRECTIONS_OPEN';
  message: string;
  /** When the block lifts by itself; null when the season has to finish first. */
  availableFrom: Date | null;
}

export interface SeasonRolloverState {
  seasonId: string;
  /** The year the next season would play. */
  nextYear: number;
  block: SeasonRolloverBlock | null;
}

export const seasonRolloverLeagueSelect = {
  id: true,
  activeSeasonId: true,
  activeSeason: { select: { year: true } },
  settings: { select: { competitionStatus: true, competitionRulesVersion: true } },
  drafts: { ...ACTIVE_SEASON_DRAFT, select: { status: true } },
} satisfies Prisma.LeagueSelect;

type SeasonRolloverLeague = {
  id: string;
  activeSeasonId: string | null;
  activeSeason: { year: number | null } | null;
  settings: { competitionStatus: string; competitionRulesVersion: number };
  drafts: ReadonlyArray<{ status: string }>;
};

/** The year after the one just played, but never a year whose AFL season has already ended. */
export function nextSeasonYear(currentYear: number | null, now: Date): number {
  const defaultYear = defaultLeagueSeasonYear(now);
  return Math.max((currentYear ?? defaultYear) + 1, defaultYear);
}

/**
 * Whether a loaded league may start its next season. The season must be COMPLETE and drafted, and its
 * last regular round must be past the stat-correction window: after a rollover nothing re-scores the
 * old season, so an AFL correction inside the window would be lost. For the same reason no matchup may
 * be waiting for a re-score (`REOPENED_MATCHUP`): the recorded result counts final matchups only.
 */
export async function loadSeasonRolloverState(
  client: {
    leagueCompetitionRound: Pick<PrismaClient['leagueCompetitionRound'], 'aggregate' | 'count'>;
  },
  league: SeasonRolloverLeague,
  now: Date
): Promise<SeasonRolloverState> {
  const seasonId = activeSeasonIdOf(league);
  const state = { seasonId, nextYear: nextSeasonYear(league.activeSeason?.year ?? null, now) };

  const currentRounds = currentFixtureRoundWhere({
    leagueId: league.id,
    seasonId,
    fixtureVersion: league.settings.competitionRulesVersion,
  });

  if (
    league.settings.competitionStatus !== 'COMPLETE' ||
    (await client.leagueCompetitionRound.count({
      where: { ...currentRounds, matchups: { some: REOPENED_MATCHUP } },
    })) > 0
  ) {
    return {
      ...state,
      block: {
        code: 'SEASON_NOT_COMPLETE',
        message: 'You can start the next season once every round of this one is final.',
        availableFrom: null,
      },
    };
  }
  if (activeSeasonDraftOf(league)?.status !== 'COMPLETED') {
    return {
      ...state,
      block: {
        code: 'DRAFT_NOT_COMPLETE',
        message: "You can start the next season once this season's draft is complete.",
        availableFrom: null,
      },
    };
  }
  const { _max } = await client.leagueCompetitionRound.aggregate({
    where: { ...currentRounds, phase: 'REGULAR' },
    _max: { startsAt: true },
  });
  // A round with no start time is never picked up by the correction sweep, so it holds nothing open.
  const availableFrom =
    _max.startsAt &&
    new Date(_max.startsAt.getTime() + FINAL_ROUND_STAT_CORRECTION_WINDOW_DAYS * DAY_MS);
  if (availableFrom && now < availableFrom) {
    return {
      ...state,
      block: {
        code: 'STAT_CORRECTIONS_OPEN',
        message: `AFL stats for the last regular round can still be corrected. You can start the next season ${FINAL_ROUND_STAT_CORRECTION_WINDOW_DAYS} days after that round began.`,
        availableFrom,
      },
    };
  }
  return { ...state, block: null };
}
