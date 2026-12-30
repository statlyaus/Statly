import 'server-only';

import type { PrismaClient } from '@prisma/client';

import { readStoredForfeit, type ForfeitSide } from '@/lib/leagues/forfeit';
import { logger } from '@/lib/logger';
import { prisma as defaultPrisma } from '@/lib/prisma';
import { ACTIVE_SEASON_DRAFT, activeSeasonDraftOf } from '@/server/draft/activeSeasonDraft';
import { activeSeasonIdOf, IN_ACTIVE_SEASON } from '@/server/leagues/activeSeason';
import { normalizeCategoryDirections } from '@/server/leagues/categoryDirections';
import { normalizeCompetitionRules } from '@/server/leagues/competitionRules';
import { countDefaultStarters, type UnsavedLineupTarget } from '@/server/leagues/defaultLineups';
import { DRAFT_STARTED_SELECT } from '@/server/leagues/draftStarted';
import { leagueJoinStatus } from '@/server/leagues/joinStatus';
import { normalizeLineupSlots, totalActiveLineupSlots } from '@/server/leagues/lineupSettings';
import {
  aggregateFinalizedCategoryTotals,
  loadLeagueMatchupReadModel,
  parseStoredCategoryRows,
  type LeagueMatchupCard,
} from '@/server/leagues/matchupReadModel';
import { isActivePrismaMembership } from '@/server/leagues/membership';
import { withRoundEtlDataCache } from '@/server/leagues/roundEtlDataCache';
import {
  buildLeagueSeasonStateFromRows,
  type LeagueSeasonState,
  type LeagueSeasonStateRound,
} from '@/server/leagues/seasonState';
import { buildLeagueStandings } from '@/server/leagues/standingsReadModel';
import { getLeagueRosterCapacity } from '@/server/rosters/rosterCapacity';
import {
  FANTASY_CATEGORIES,
  normalizeFantasyCategoryKeys,
  REAL_DATA_NINE_CATEGORY_PRESET,
  type FantasyCategoryKey,
} from '@/types/fantasyCategories';
import {
  TEAM_SYMBOL_FRAMING_SELECT,
  logoFramingFields,
  type TeamSymbolFraming,
} from '@/lib/teamSymbol';

type ManagerHomeClient = Pick<
  PrismaClient,
  | 'leagueMember'
  | 'leagueTradeOffer'
  | 'teamAction'
  | 'league'
  | 'leagueCompetitionRound'
  | 'leagueStanding'
  | 'leagueMatchup'
  | 'leagueLineup'
  | 'leagueMatchupScore'
> & {
  socialMessage?: Pick<PrismaClient['socialMessage'], 'findMany'>;
};

export type ManagerHomeLeagueStatus =
  | { kind: 'draft_live'; draftId: string; currentPick: number; totalPicks: number }
  | { kind: 'draft_paused'; draftId: string }
  | { kind: 'draft_scheduled'; draftId: string | null; startsAt: string | null }
  | { kind: 'round_live'; roundLabel: string; endsAt: string | null }
  | { kind: 'round_upcoming'; roundLabel: string; startsAt: string | null }
  | { kind: 'season_complete' }
  | { kind: 'season_setup' };

export interface ManagerHomeTeam {
  teamName: string;
  logoUrl: string | null;
  /** Only when the owner moved or zoomed the symbol in team settings. */
  logoFraming?: TeamSymbolFraming;
}

export type CategoryResult = 'won' | 'lost' | 'drawn' | 'pending';

export interface ManagerHomeMatchup {
  roundLabel: string;
  status: 'live' | 'final' | 'scheduled';
  endsAt: string | null;
  startsAt: string | null;
  yourCategoryWins: number;
  opponentCategoryWins: number;
  /** The live score could not be read: the wins above are not a score. */
  scoreUnavailable?: true;
  opponent: ManagerHomeTeam | null;
  /** Final matchups only. The viewer is always `home` here, whichever side they played on. */
  forfeit?: ForfeitSide;
  categories: Array<{
    key: FantasyCategoryKey;
    label: string;
    shortLabel: string;
    result: CategoryResult;
    /** Null until the round has started. */
    yourValue: number | null;
    opponentValue: number | null;
  }>;
}

export type FormResult = 'W' | 'L' | 'D';

export interface ManagerHomeLadderRow {
  position: number;
  teamName: string;
  logoUrl: string | null;
  logoFraming?: TeamSymbolFraming;
  wins: number;
  losses: number;
  draws: number;
  categoryWins: number;
  categoryLosses: number;
  isYou: boolean;
}

export interface ManagerHomeMember {
  teamName: string;
  logoUrl: string | null;
  logoFraming?: TeamSymbolFraming;
  draftSlot: number | null;
  isYou: boolean;
}

export interface ManagerHomeCategory {
  key: FantasyCategoryKey;
  label: string;
  shortLabel: string;
}

export interface ManagerHomeDraftSettings {
  draftType: string;
  pickSeconds: number;
  /** Every spot on a roster, bench included. */
  rosterSize: number;
  scoringMode: string;
}

export interface ManagerHomeActivityItem {
  id: string;
  content: string;
  createdAt: string;
  involvesYourTeam: boolean;
  involvesOpponent: boolean;
}

export interface ManagerHomeLeague {
  leagueId: string;
  leagueName: string;
  teamName: string;
  logoUrl: string | null;
  logoFraming?: TeamSymbolFraming;
  role: 'commissioner' | 'manager';
  memberCount: number;
  maxTeams: number;
  timeZone: string;
  seasonLabel: string | null;
  status: ManagerHomeLeagueStatus;
  record: { wins: number; losses: number; draws: number; rank: number; teams: number } | null;
  matchup: ManagerHomeMatchup | null;
  /**
   * The next round's team. Until the coach saves one, `filled` counts the default he will get. Null
   * when that could not be worked out.
   */
  lineup: {
    round: number;
    roundLabel: string;
    filled: number;
    required: number;
    locksAt: string | null;
  } | null;
  /** Most recent first, finalised matchups only. */
  form: FormResult[];
  /** Top four plus your row when you are outside it. */
  ladder: ManagerHomeLadderRow[] | null;
  tradeOffersAwaitingYou: { count: number; earliestExpiresAt: string | null };
  pendingWaiverClaims: number;
  /** Null once no new team can join, so no page offers a code the join command would refuse. */
  inviteCode?: string | null;
  yourDraftSlot?: number | null;
  categories?: ManagerHomeCategory[];
  draftSettings?: ManagerHomeDraftSettings;
  members?: ManagerHomeMember[];
  recentActivity?: ManagerHomeActivityItem[];
}

export interface ManagerHome {
  generatedAt: string;
  leagues: ManagerHomeLeague[];
}

type SeasonStateLoader = (input: {
  leagueId: string;
  userId: string;
  now: Date;
}) => Promise<LeagueSeasonState | null>;

/** Derive the post-draft competition status from the authorised season state. */
export function deriveSeasonStatus(seasonState: LeagueSeasonState | null): ManagerHomeLeagueStatus {
  if (!seasonState) return { kind: 'season_setup' };
  if (seasonState.competitionStatus === 'COMPLETE') return { kind: 'season_complete' };

  const live = seasonState.schedule.find((round) => round.status === 'in_progress');
  if (live) return { kind: 'round_live', roundLabel: live.roundLabel, endsAt: live.endsAt };

  const upcoming = seasonState.schedule.find((round) => round.status === 'scheduled');
  if (upcoming) {
    return { kind: 'round_upcoming', roundLabel: upcoming.roundLabel, startsAt: upcoming.startsAt };
  }

  const allFinal =
    seasonState.schedule.length > 0 &&
    seasonState.schedule.every(
      (round) => round.status === 'final' || round.status === 'no_matchup'
    );
  return allFinal ? { kind: 'season_complete' } : { kind: 'season_setup' };
}

function parseCategories(value: unknown): FantasyCategoryKey[] {
  return normalizeFantasyCategoryKeys(value, REAL_DATA_NINE_CATEGORY_PRESET);
}

/** The round a manager cares about now: the live one, else the next, else the most recent. */
function focusRound(schedule: LeagueSeasonStateRound[]): LeagueSeasonStateRound | null {
  return (
    schedule.find((round) => round.status === 'in_progress') ??
    schedule.find((round) => round.status === 'scheduled') ??
    [...schedule].reverse().find((round) => round.status === 'final') ??
    null
  );
}

type LiveMatchup = Pick<
  LeagueMatchupCard,
  'status' | 'homeCategoryWins' | 'awayCategoryWins' | 'categoryRows'
>;
type LiveMatchupLoader = (input: {
  leagueId: string;
  userId: string;
  round: number;
}) => Promise<LiveMatchup | null>;

/** The viewer's own matchup, scored exactly as the Matchups page scores it. */
const loadLiveMatchupCard: LiveMatchupLoader = async (input) =>
  (await loadLeagueMatchupReadModel({ ...input, canManage: false }))?.matchups[0] ?? null;

/**
 * Read model for the signed-in manager's home page. Every value comes from Prisma, which owns
 * league, membership, draft, competition, standings, lineup, trade and waiver state.
 */
export async function loadManagerHome(
  input: { userId: string; now?: Date },
  client: ManagerHomeClient = defaultPrisma,
  loadSeasonState?: SeasonStateLoader,
  loadLiveMatchup: LiveMatchupLoader = loadLiveMatchupCard,
  countUnsavedStarters: (
    targets: readonly UnsavedLineupTarget[],
    now: Date
  ) => Promise<ReadonlyMap<string, number>> = countDefaultStarters
): Promise<ManagerHome> {
  const now = input.now ?? new Date();

  const memberships = (
    await client.leagueMember.findMany({
      where: { userId: input.userId },
      orderBy: { joinedAt: 'desc' },
      select: {
        id: true,
        role: true,
        teamName: true,
        teamLogoUrl: true,
        ...TEAM_SYMBOL_FRAMING_SELECT,
        isActive: true,
        status: true,
        league: {
          select: {
            id: true,
            name: true,
            inviteCode: true,
            categoriesJson: true,
            activeSeasonId: true,
            settings: {
              select: {
                maxTeams: true,
                timeZone: true,
                startAt: true,
                draftType: true,
                pickSeconds: true,
                rosterSize: true,
                benchSize: true,
                scoringMode: true,
                lineupSlotsJson: true,
                competitionStatus: true,
                competitionPublishedAt: true,
                competitionRulesVersion: true,
                competitionRulesJson: true,
                categoryDirectionsJson: true,
              },
            },
            activeSeason: {
              select: { id: true, label: true, year: true, startsAt: true, endsAt: true },
            },
            drafts: {
              ...ACTIVE_SEASON_DRAFT,
              select: {
                id: true,
                currentPick: true,
                totalPicks: true,
                orders: { select: { memberId: true, slot: true } },
                ...DRAFT_STARTED_SELECT,
              },
            },
            members: {
              select: {
                id: true,
                teamName: true,
                teamLogoUrl: true,
                ...TEAM_SYMBOL_FRAMING_SELECT,
                isActive: true,
                status: true,
              },
            },
          },
        },
      },
    })
  ).filter(isActivePrismaMembership);

  if (memberships.length === 0) {
    return { generatedAt: now.toISOString(), leagues: [] };
  }

  const memberIds = memberships.map((membership) => membership.id);
  const memberLeague = new Map(
    memberships.map((membership) => [membership.id, membership.league.id])
  );

  const completedMemberships = memberships.filter((membership) => {
    const draft = activeSeasonDraftOf(membership.league);
    return (
      draft !== null &&
      draft.status !== 'LIVE' &&
      draft.status !== 'PAUSED' &&
      draft.status !== 'SCHEDULED'
    );
  });

  const seasonPairs = completedMemberships.map((membership) => ({
    leagueId: membership.league.id,
    seasonId: activeSeasonIdOf(membership.league),
  }));

  const allActiveSeasonPairs = memberships
    .filter((membership) => Boolean(membership.league.activeSeasonId))
    .map((membership) => ({
      leagueId: membership.league.id,
      seasonId: activeSeasonIdOf(membership.league),
    }));

  const [offers, waiverClaims, allStandings, allFinalScores, seasonStateByLeagueId, allActivity] =
    await Promise.all([
      client.leagueTradeOffer.findMany({
        where: {
          recipientMemberId: { in: memberIds },
          thread: IN_ACTIVE_SEASON,
          status: 'PROPOSED',
          expiresAt: { gt: now },
        },
        select: { recipientMemberId: true, expiresAt: true },
      }),
      client.teamAction.findMany({
        where: {
          memberId: { in: memberIds },
          ...IN_ACTIVE_SEASON,
          actionType: 'WAIVER_CLAIM',
          status: 'PENDING',
        },
        select: { memberId: true },
      }),
      seasonPairs.length > 0
        ? client.leagueStanding.findMany({
            where: { OR: seasonPairs },
            select: {
              id: true,
              leagueId: true,
              memberId: true,
              wins: true,
              losses: true,
              draws: true,
              categoryWins: true,
              categoryLosses: true,
              categoryDraws: true,
              pointsFor: true,
              pointsAgainst: true,
            },
          })
        : Promise.resolve([]),
      seasonPairs.length > 0
        ? client.leagueMatchupScore.findMany({
            where: { OR: seasonPairs.map((pair) => ({ ...pair, status: 'FINAL' })) },
            orderBy: { round: 'desc' },
            select: {
              leagueId: true,
              memberId: true,
              matchupWin: true,
              matchupLoss: true,
              categoriesJson: true,
              matchup: { select: { fixtureVersion: true, phase: true } },
            },
          })
        : Promise.resolve([]),
      (async () => {
        const map = new Map<string, LeagueSeasonState | null>();
        if (completedMemberships.length === 0) return map;

        if (loadSeasonState) {
          const entries = await Promise.all(
            completedMemberships.map(async (membership) => {
              const state = await loadSeasonState({
                leagueId: membership.league.id,
                userId: input.userId,
                now,
              });
              return [membership.league.id, state] as const;
            })
          );
          for (const [leagueId, state] of entries) {
            map.set(leagueId, state);
          }
          return map;
        }

        const roundTargets = completedMemberships
          .filter((membership) => membership.league.activeSeason)
          .map((membership) => ({
            leagueId: membership.league.id,
            seasonId: membership.league.activeSeason!.id,
            fixtureVersion: membership.league.settings.competitionRulesVersion,
          }));

        const allRounds =
          roundTargets.length > 0
            ? await client.leagueCompetitionRound.findMany({
                where: { OR: roundTargets },
                orderBy: { round: 'asc' },
                select: {
                  id: true,
                  leagueId: true,
                  round: true,
                  aflRound: true,
                  phase: true,
                  status: true,
                  startsAt: true,
                  endsAt: true,
                },
              })
            : [];

        const roundsByLeague = new Map<string, typeof allRounds>();
        for (const round of allRounds) {
          const list = roundsByLeague.get(round.leagueId);
          if (list) list.push(round);
          else roundsByLeague.set(round.leagueId, [round]);
        }

        for (const membership of completedMemberships) {
          const league = membership.league;
          map.set(
            league.id,
            buildLeagueSeasonStateFromRows(league, roundsByLeague.get(league.id) ?? [], now)
          );
        }
        return map;
      })(),
      allActiveSeasonPairs.length > 0 && client.socialMessage
        ? Promise.all(
            allActiveSeasonPairs.map((pair) =>
              client.socialMessage!.findMany({
                where: {
                  leagueId: pair.leagueId,
                  seasonId: pair.seasonId,
                  type: 'SYSTEM',
                  deletedAt: null,
                },
                orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
                take: 6,
                select: {
                  id: true,
                  leagueId: true,
                  content: true,
                  createdAt: true,
                },
              })
            )
          ).then((groups) => groups.flat())
        : Promise.resolve([]),
    ]);

  const offersByLeague = new Map<string, { count: number; earliest: Date | null }>();
  for (const offer of offers) {
    const leagueId = memberLeague.get(offer.recipientMemberId);
    if (!leagueId) continue;
    const entry = offersByLeague.get(leagueId) ?? { count: 0, earliest: null };
    entry.count += 1;
    if (!entry.earliest || offer.expiresAt < entry.earliest) entry.earliest = offer.expiresAt;
    offersByLeague.set(leagueId, entry);
  }

  const claimsByLeague = new Map<string, number>();
  for (const claim of waiverClaims) {
    const leagueId = memberLeague.get(claim.memberId);
    if (!leagueId) continue;
    claimsByLeague.set(leagueId, (claimsByLeague.get(leagueId) ?? 0) + 1);
  }

  type StandingRow = (typeof allStandings)[number];
  const standingsByLeague = new Map<string, StandingRow[]>();
  for (const row of allStandings) {
    const leagueId = row.leagueId;
    if (!leagueId) continue;
    const list = standingsByLeague.get(leagueId);
    if (list) list.push(row);
    else standingsByLeague.set(leagueId, [row]);
  }

  type FinalScoreRow = (typeof allFinalScores)[number];
  const finalScoresByLeague = new Map<string, FinalScoreRow[]>();
  for (const row of allFinalScores) {
    const leagueId = row.leagueId;
    if (!leagueId) continue;
    const list = finalScoresByLeague.get(leagueId);
    if (list) list.push(row);
    else finalScoresByLeague.set(leagueId, [row]);
  }

  type ActivityRow = (typeof allActivity)[number];
  const activityByLeague = new Map<string, ActivityRow[]>();
  for (const event of allActivity) {
    const list = activityByLeague.get(event.leagueId);
    if (list) {
      if (list.length < 6) list.push(event);
    } else {
      activityByLeague.set(event.leagueId, [event]);
    }
  }

  const focusRoundByLeague = new Map<string, LeagueSeasonStateRound>();
  const nextRoundByLeague = new Map<string, LeagueSeasonStateRound>();
  const matchupTargets: Array<{
    competitionRoundId: string;
    OR: Array<{ homeMemberId: string } | { awayMemberId: string } | { byeMemberId: string }>;
  }> = [];
  const lineupTargets: Array<{
    leagueId: string;
    seasonId: string;
    memberId: string;
    round: number;
  }> = [];

  for (const membership of completedMemberships) {
    const league = membership.league;
    const state = seasonStateByLeagueId.get(league.id) ?? null;
    const round = state ? focusRound(state.schedule) : null;
    if (round) {
      focusRoundByLeague.set(league.id, round);
      matchupTargets.push({
        competitionRoundId: round.id,
        OR: [
          { homeMemberId: membership.id },
          { awayMemberId: membership.id },
          { byeMemberId: membership.id },
        ],
      });
    }
    const nextRound = state?.schedule.find((candidate) => candidate.status === 'scheduled');
    if (nextRound) {
      nextRoundByLeague.set(league.id, nextRound);
      lineupTargets.push({
        leagueId: league.id,
        seasonId: activeSeasonIdOf(league),
        memberId: membership.id,
        round: nextRound.round,
      });
    }
  }

  const [allMatchups, allLineups] = await Promise.all([
    matchupTargets.length > 0
      ? client.leagueMatchup.findMany({
          where: { OR: matchupTargets },
          select: {
            competitionRoundId: true,
            homeMemberId: true,
            awayMemberId: true,
            byeMemberId: true,
            homeCategoryWins: true,
            awayCategoryWins: true,
            scores: {
              where: { memberId: { in: memberIds } },
              select: { memberId: true, categoriesJson: true },
            },
          },
        })
      : Promise.resolve([]),
    lineupTargets.length > 0
      ? client.leagueLineup.findMany({
          where: { OR: lineupTargets },
          select: {
            leagueId: true,
            memberId: true,
            round: true,
            players: {
              where: { slot: { in: ['FWD', 'DEF', 'MID', 'RUC', 'UTIL'] } },
              select: { id: true },
            },
          },
        })
      : Promise.resolve([]),
  ]);

  const matchupByRoundAndMember = new Map<string, (typeof allMatchups)[number]>();
  for (const found of allMatchups) {
    const roundId = found.competitionRoundId;
    if (!roundId) continue;
    if (found.homeMemberId) matchupByRoundAndMember.set(`${roundId}:${found.homeMemberId}`, found);
    if (found.awayMemberId) matchupByRoundAndMember.set(`${roundId}:${found.awayMemberId}`, found);
    if (found.byeMemberId) matchupByRoundAndMember.set(`${roundId}:${found.byeMemberId}`, found);
  }

  // A round under way has no stored score until it is final, so its score is worked out as the
  // Matchups page does. One league at a time: each read uses several connections, and the leagues
  // share one read of the AFL round.
  const liveByLeague = new Map<string, LiveMatchup | null>();
  await withRoundEtlDataCache(async () => {
    for (const { id: memberId, league } of completedMemberships) {
      const round = focusRoundByLeague.get(league.id);
      const found = round && matchupByRoundAndMember.get(`${round.id}:${memberId}`);
      if (round?.status !== 'in_progress' || !found?.homeMemberId || !found.awayMemberId) continue;
      const live = await loadLiveMatchup({
        leagueId: league.id,
        userId: input.userId,
        round: round.round,
      }).catch((error: unknown) => {
        logger.error('Live score unavailable for manager home', { leagueId: league.id, error });
        return null;
      });
      liveByLeague.set(league.id, live);
    }
  });

  const lineupByKey = new Map<string, (typeof allLineups)[number]>();
  for (const saved of allLineups) {
    lineupByKey.set(`${saved.leagueId}:${saved.memberId}:${saved.round}`, saved);
  }
  const unsavedTargets = completedMemberships.flatMap(
    ({ id: memberId, league }): UnsavedLineupTarget[] => {
      const next = nextRoundByLeague.get(league.id);
      if (!next || lineupByKey.has(`${league.id}:${memberId}:${next.round}`)) return [];
      return [
        {
          leagueId: league.id,
          seasonId: activeSeasonIdOf(league),
          seasonYear: league.activeSeason?.year ?? null,
          memberId,
          round: next.round,
          aflRound: next.aflRound,
          categoriesJson: league.categoriesJson,
          settings: league.settings,
        },
      ];
    }
  );
  const defaultStarters =
    unsavedTargets.length > 0
      ? await countUnsavedStarters(unsavedTargets, now).catch((error: unknown) => {
          logger.error('Default lineups unavailable for manager home', { error });
          return new Map<string, number>();
        })
      : new Map<string, number>();

  const leagues = memberships.map((membership): ManagerHomeLeague => {
    const league = membership.league;
    const draft = activeSeasonDraftOf(league);
    const activeMembers = league.members.filter(isActivePrismaMembership);

    let status: ManagerHomeLeagueStatus;
    let record: ManagerHomeLeague['record'] = null;
    let matchup: ManagerHomeMatchup | null = null;
    let lineup: ManagerHomeLeague['lineup'] = null;
    let form: FormResult[] = [];
    let ladder: ManagerHomeLeague['ladder'] = null;

    if (draft?.status === 'LIVE') {
      status = {
        kind: 'draft_live',
        draftId: draft.id,
        currentPick: draft.currentPick,
        totalPicks: draft.totalPicks,
      };
    } else if (draft?.status === 'PAUSED') {
      status = { kind: 'draft_paused', draftId: draft.id };
    } else if (!draft || draft.status === 'SCHEDULED') {
      status = {
        kind: 'draft_scheduled',
        draftId: draft?.id ?? null,
        startsAt: league.settings.startAt?.toISOString() ?? null,
      };
    } else {
      const seasonState = seasonStateByLeagueId.get(league.id) ?? null;
      status = deriveSeasonStatus(seasonState);

      const round = focusRoundByLeague.get(league.id) ?? null;
      const standingRows = standingsByLeague.get(league.id) ?? [];
      const leagueFinalScores = finalScoresByLeague.get(league.id) ?? [];

      if (standingRows.length > 0) {
        const categories = parseCategories(league.categoriesJson);
        const rules = normalizeCompetitionRules(
          league.settings.competitionRulesJson,
          categories[0] ?? 'goals'
        );
        const categoryDirections = normalizeCategoryDirections(
          categories,
          league.settings.categoryDirectionsJson
        );
        const fixtureVersion = league.settings.competitionRulesVersion;
        const regularFinalScores = leagueFinalScores.filter(
          (score) =>
            score.categoriesJson != null &&
            (!score.matchup ||
              (score.matchup.phase === 'REGULAR' &&
                (fixtureVersion === undefined || score.matchup.fixtureVersion === fixtureVersion)))
        );
        const table = buildLeagueStandings({
          members: activeMembers,
          standings: standingRows,
          tieBreakCategoryTotalByMemberId: aggregateFinalizedCategoryTotals(
            regularFinalScores,
            rules.standingsTieBreakCategory
          ),
          tieBreakDirection: categoryDirections[rules.standingsTieBreakCategory],
        });
        const index = table.findIndex((row) => row.memberId === membership.id);
        if (index >= 0) {
          const row = table[index];
          record = {
            wins: row.wins,
            losses: row.losses,
            draws: row.draws,
            rank: index + 1,
            teams: table.length,
          };
        }
        ladder = table
          .map((row, position) => ({
            position: position + 1,
            teamName: row.teamName,
            logoUrl: row.teamLogoUrl,
            ...(row.teamLogoFraming ? { logoFraming: row.teamLogoFraming } : {}),
            wins: row.wins,
            losses: row.losses,
            draws: row.draws,
            categoryWins: row.categoryWins,
            categoryLosses: row.categoryLosses,
            isYou: row.memberId === membership.id,
          }))
          .filter((row) => row.position <= 4 || row.isYou);
      }

      const recent = leagueFinalScores
        .filter((score) => !score.memberId || score.memberId === membership.id)
        .slice(0, 5);
      form = recent.map((score) => (score.matchupWin ? 'W' : score.matchupLoss ? 'L' : 'D'));

      if (round) {
        const found = matchupByRoundAndMember.get(`${round.id}:${membership.id}`) ?? null;

        if (found) {
          const isHome = found.homeMemberId === membership.id;
          const opponentId = isHome ? found.awayMemberId : found.homeMemberId;
          const opponent = league.members.find((member) => member.id === opponentId) ?? null;
          const viewerScore =
            found.scores.find((s) => !s.memberId || s.memberId === membership.id) ??
            found.scores[0];
          const live = liveByLeague.get(league.id);
          const scoreUnavailable = live === null;
          const rows = live?.categoryRows ?? parseStoredCategoryRows(viewerScore?.categoriesJson);
          // The round can open before its first AFL game does.
          const notStarted = live?.status === 'SCHEDULED';
          const played = round.status !== 'scheduled' && !notStarted && !scoreUnavailable;
          const { homeCategoryWins, awayCategoryWins } = live ?? found;
          // Each team's own score is stored from its own side, so the viewer's own reads as home even
          // when they played away.
          const viewerReadsAsHome =
            !live && viewerScore?.memberId ? viewerScore.memberId === membership.id : isHome;
          const forfeit =
            round.status === 'final' && viewerScore?.memberId === membership.id
              ? readStoredForfeit(viewerScore.categoriesJson)
              : undefined;

          matchup = {
            roundLabel: round.roundLabel,
            status:
              round.status === 'in_progress' && !notStarted
                ? 'live'
                : round.status === 'final'
                  ? 'final'
                  : 'scheduled',
            startsAt: round.startsAt,
            endsAt: round.endsAt,
            yourCategoryWins: isHome ? homeCategoryWins : awayCategoryWins,
            opponentCategoryWins: isHome ? awayCategoryWins : homeCategoryWins,
            ...(scoreUnavailable ? { scoreUnavailable } : {}),
            opponent: opponent
              ? {
                  teamName: opponent.teamName,
                  logoUrl: opponent.teamLogoUrl,
                  ...logoFramingFields(opponent),
                }
              : null,
            ...(forfeit ? { forfeit } : {}),
            categories: parseCategories(league.categoriesJson).map((key) => {
              const row = rows.find((candidate) => candidate.category === key);
              let result: CategoryResult = 'pending';
              if (played && row) {
                result =
                  row.winner === 'draw'
                    ? forfeit === 'both'
                      ? 'lost'
                      : 'drawn'
                    : (row.winner === 'home') === viewerReadsAsHome
                      ? 'won'
                      : 'lost';
              }
              const category = FANTASY_CATEGORIES[key];
              return {
                key,
                label: category.label,
                shortLabel: category.shortLabel ?? category.label,
                result,
                yourValue:
                  played && row ? (viewerReadsAsHome ? row.homeValue : row.awayValue) : null,
                opponentValue:
                  played && row ? (viewerReadsAsHome ? row.awayValue : row.homeValue) : null,
              };
            }),
          };
        }
      }

      const nextRound = nextRoundByLeague.get(league.id);
      if (nextRound) {
        const saved = lineupByKey.get(`${league.id}:${membership.id}:${nextRound.round}`);
        const filled = saved?.players.length ?? defaultStarters.get(membership.id);
        if (filled !== undefined) {
          lineup = {
            round: nextRound.round,
            roundLabel: nextRound.roundLabel,
            filled,
            required: totalActiveLineupSlots(normalizeLineupSlots(league.settings.lineupSlotsJson)),
            locksAt: nextRound.startsAt,
          };
        }
      }
    }

    const offerEntry = offersByLeague.get(league.id);
    const categoryKeys = parseCategories(league.categoriesJson);
    const categories: ManagerHomeCategory[] = categoryKeys.map((key) => {
      const category = FANTASY_CATEGORIES[key];
      return {
        key,
        label: category.label,
        shortLabel: category.shortLabel ?? category.label,
      };
    });
    const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const buildTeamMatcher = (name: string | null | undefined): RegExp | null => {
      const trimmed = name?.trim() ?? '';
      if (!trimmed) return null;
      return new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(trimmed)}(?![\\p{L}\\p{N}])`, 'iu');
    };
    const teamMatcher = buildTeamMatcher(membership.teamName);
    const opponentMatcher = buildTeamMatcher(matchup?.opponent?.teamName);
    const recentActivity: ManagerHomeActivityItem[] = (activityByLeague.get(league.id) ?? []).map(
      (event) => ({
        id: event.id,
        content: event.content,
        createdAt: event.createdAt.toISOString(),
        involvesYourTeam: teamMatcher ? teamMatcher.test(event.content) : false,
        involvesOpponent: opponentMatcher ? opponentMatcher.test(event.content) : false,
      })
    );
    // The draft's own order. A member's `draftSlot` is set on joining, before any order exists.
    const draftSlots = new Map(
      (activeSeasonDraftOf(league)?.orders ?? []).map((order) => [order.memberId, order.slot])
    );
    const members: ManagerHomeMember[] = activeMembers.map((member) => ({
      teamName: member.teamName,
      logoUrl: member.teamLogoUrl,
      ...logoFramingFields(member),
      draftSlot: draftSlots.get(member.id) ?? null,
      isYou: member.id === membership.id,
    }));

    return {
      leagueId: league.id,
      leagueName: league.name,
      teamName: membership.teamName,
      logoUrl: membership.teamLogoUrl,
      ...logoFramingFields(membership),
      role: membership.role === 'OWNER' ? 'commissioner' : 'manager',
      memberCount: activeMembers.length,
      maxTeams: league.settings.maxTeams,
      timeZone: league.settings.timeZone,
      seasonLabel: league.activeSeason?.label ?? null,
      status,
      record,
      matchup,
      lineup,
      form,
      ladder,
      tradeOffersAwaitingYou: {
        count: offerEntry?.count ?? 0,
        earliestExpiresAt: offerEntry?.earliest?.toISOString() ?? null,
      },
      pendingWaiverClaims: claimsByLeague.get(league.id) ?? 0,
      inviteCode:
        leagueJoinStatus({
          draft: activeSeasonDraftOf(league),
          settings: league.settings,
          activeMemberCount: activeMembers.length,
        }) === 'open'
          ? league.inviteCode
          : null,
      yourDraftSlot: draftSlots.get(membership.id) ?? null,
      categories,
      draftSettings: {
        draftType: league.settings.draftType ?? 'SNAKE',
        pickSeconds: league.settings.pickSeconds ?? 90,
        rosterSize: getLeagueRosterCapacity(league.settings),
        scoringMode: league.settings.scoringMode ?? 'H2H_EACH_CATEGORY',
      },
      members,
      recentActivity,
    };
  });

  return { generatedAt: now.toISOString(), leagues };
}
