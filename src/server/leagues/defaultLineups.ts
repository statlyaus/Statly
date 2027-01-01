import {
  buildDefaultLineup,
  scorePlayersByStats,
  type AutoFillPlayer,
  type AutoFillSpot,
} from '@/lib/leagues/lineupAutoFill';
import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { activeSeasonIdOf } from '@/server/leagues/activeSeason';
import { BLOODSUCKER_AUTO_FILL_ACQUIRED_BY } from './bloodsuckerWindow';
import { normalizeCategoryDirections } from '@/server/leagues/categoryDirections';
import { loadInjuryLookup, type InjuryListing } from '@/server/injuries/injuryListReadModel';
import { normalizeCompetitionRules } from '@/server/leagues/competitionRules';
import {
  INTERACTIVE_LEAGUE_LOCK,
  LeagueBusyError,
  lockLeagueRowOrBusy,
} from '@/server/leagues/leagueRowLock';
import { lineupBeforeAutosubs } from '@/server/leagues/lineupBeforeAutosubs';
import {
  findPlayersInOtherLineups,
  loadLineupRoundSummaries,
  loadRoundPlayerFixtures,
  normalizeLegacyBenchAssignments,
  type LineupRoundSummary,
  type RoundPlayerFixture,
} from '@/server/leagues/lineupService';
import { isCountedSlot } from '@/server/leagues/matchupScoringEngine';
import { normalizeLineupSlots } from '@/server/leagues/lineupSettings';
import type { LineupSlotSettings } from '@/server/leagues/scoringTypes';
import { listLatestSeasonStatPlayers, listStatSeasons } from '@/server/players/playerPoolReadModel';
import { buildLeaguePlayerStatDatasetForTargets } from '@/server/players/readModels/leaguePlayerStatReadModel';
import {
  normalizeFantasyCategoryKeys,
  REAL_DATA_NINE_CATEGORY_PRESET,
  type FantasyCategoryKey,
} from '@/types/fantasyCategories';
import type { Player } from '@/types/players';

type SourcePlayer = Player;
type DefaultLineupClient = Pick<
  typeof prisma,
  | '$transaction'
  | 'league'
  | 'leagueLineup'
  | 'leagueRosterPlayer'
  | 'injuryListSnapshot'
  | 'injuryListEntry'
>;

/** On-field groups in team-sheet order, then interchange. */
const FIELD_SLOT_ORDER = ['DEF', 'MID', 'RUC', 'FWD', 'UTIL'] as const;

export function parseLeagueCategories(value: unknown): FantasyCategoryKey[] {
  return normalizeFantasyCategoryKeys(value, REAL_DATA_NINE_CATEGORY_PRESET);
}

export function buildLineupSpots(
  lineupSlots: LineupSlotSettings,
  interchangeSlots: number
): AutoFillSpot[] {
  const field = FIELD_SLOT_ORDER.flatMap((slot) =>
    Array.from({ length: Math.max(0, lineupSlots[slot] ?? 0) }, (_, slotIndex) => ({
      slot,
      slotIndex,
    }))
  );
  const interchange = Array.from({ length: Math.max(0, interchangeSlots) }, (_, slotIndex) => ({
    slot: 'INTERCHANGE' as const,
    slotIndex,
  }));
  return [...field, ...interchange];
}

/**
 * Candidates for a default lineup. `ignoreGameStarts` treats players whose game has started as
 * available, for a default that stands in for the lineup the team had before the round began.
 */
export function toAutoFillPlayers({
  roster,
  fixturesByPlayerId,
  injuryFor,
  scores,
  now,
  ignoreGameStarts = false,
}: {
  roster: ReadonlyArray<{ playerId: string; name: string; position: string | null }>;
  fixturesByPlayerId: ReadonlyMap<string, RoundPlayerFixture>;
  injuryFor: (player: { playerId: string }) => Pick<InjuryListing, 'blocksSelection'> | null;
  scores: ReadonlyMap<string, number>;
  now: Date;
  ignoreGameStarts?: boolean;
}): AutoFillPlayer[] {
  return roster.map((player) => {
    const fixture = fixturesByPlayerId.get(player.playerId);
    const started = Boolean(fixture?.startsAt && fixture.startsAt <= now);
    return {
      playerId: player.playerId,
      position: player.position,
      available:
        !fixture?.bye && !injuryFor(player)?.blocksSelection && (ignoreGameStarts || !started),
      score: scores.get(player.playerId) ?? 0,
    };
  });
}

/** Season per-game scores for ranking, or an empty map when the stat feed is unavailable. */
function scoreRosterPlayers({
  sourcePlayers,
  roster,
  categoriesJson,
  categoryDirectionsJson,
}: {
  sourcePlayers: readonly SourcePlayer[];
  roster: ReadonlyArray<{ playerId: string; name: string; club: string }>;
  categoriesJson: unknown;
  categoryDirectionsJson: unknown;
}): Map<string, number> {
  if (sourcePlayers.length === 0 || roster.length === 0) return new Map();
  const categories = parseLeagueCategories(categoriesJson);
  const dataset = buildLeaguePlayerStatDatasetForTargets(
    sourcePlayers,
    roster.map((player) => ({ id: player.playerId, name: player.name, club: player.club })),
    {
      categories,
      categoryDirections: normalizeCategoryDirections(categories, categoryDirectionsJson),
    }
  );
  return scorePlayersByStats(dataset.columns, dataset.playersById);
}

/** How a squad is first filled. A draft that ends late still gives the team its players that round. */
const SQUAD_BUILDING: readonly string[] = ['DRAFT', BLOODSUCKER_AUTO_FILL_ACQUIRED_BY];

/**
 * The last moment a coach could have picked a player for the round: the round lock, or his own game
 * when players lock one by one (the round's start while his game time is unknown). Null when nothing
 * has a time yet, or he has a bye.
 */
function lastPickAt(
  summary: LineupRoundSummary | undefined,
  locksByGame: boolean,
  fixture: RoundPlayerFixture | undefined
): Date | null {
  const gameLock =
    locksByGame && !fixture?.bye ? (fixture?.startsAt ?? summary?.startsAt ?? null) : null;
  const locks = [summary?.lockAt, gameLock].filter((date): date is Date => date instanceof Date);
  return locks.sort((left, right) => left.getTime() - right.getTime())[0] ?? null;
}

/**
 * Gives every listed member a lineup for `round` when they have not saved one.
 *
 * The default is the member's previous lineup (players still in the squad and in position), with
 * gaps filled by position from fit players; a member with no earlier lineup gets a team picked
 * by position. Managers only need to confirm changes, and no matchup goes unscored because a
 * team never set a lineup. Members who already have players in a lineup for the round are left untouched;
 * a lineup with nobody in it counts as not set, because a drop or a trade can empty one.
 *
 * The default stands in for the lineup the coach could have had, so it leaves out a player who is in
 * another member's lineup for the round, and one who joined the squad (other than by the draft
 * or the Bloodsucker's auto-fill) after he could last have been picked. Each lineup is written under the League row lock against the
 * roster of that moment; when the league is busy the rest wait for the next run.
 *
 * Returns the number of lineups created, and adds to `nobodyEligible` each member whose whole squad was
 * left out or fits no spot: that team had nobody to play, so scoring lets it forfeit (`loadRoundForfeits`).
 */
export async function ensureDefaultLineups({
  leagueId,
  round,
  memberIds,
  now = new Date(),
  nobodyEligible,
  client = prisma,
}: {
  leagueId: string;
  round: number;
  memberIds: readonly string[];
  now?: Date;
  nobodyEligible?: Set<string>;
  client?: DefaultLineupClient;
}): Promise<number> {
  const uniqueMemberIds = [...new Set(memberIds)];
  if (!Number.isSafeInteger(round) || round <= 0 || uniqueMemberIds.length === 0) return 0;

  const league = await client.league.findUnique({
    where: { id: leagueId },
    include: { settings: true },
  });
  if (!league?.settings) return 0;
  const seasonId = activeSeasonIdOf(league);

  const existing = await client.leagueLineup.findMany({
    where: { leagueId, seasonId, round, memberId: { in: uniqueMemberIds }, players: { some: {} } },
    select: { memberId: true },
  });
  const withLineup = new Set(existing.map((lineup) => lineup.memberId));
  const missing = uniqueMemberIds.filter((memberId) => !withLineup.has(memberId));
  if (missing.length === 0) return 0;
  const rules = normalizeCompetitionRules(league.settings.competitionRulesJson, 'goals');
  const spots = buildLineupSpots(
    normalizeLineupSlots(league.settings.lineupSlotsJson),
    rules.interchangeSlots
  );

  const rosterRows = await client.leagueRosterPlayer.findMany({
    where: { leagueId, memberId: { in: missing } },
    include: { player: true },
  });
  const roster = rosterRows.map((row) => ({
    memberId: row.memberId,
    playerId: row.playerId,
    name: row.player.name,
    club: row.player.club,
    position: row.player.position,
  }));

  // Its lock times decide who was available, so a failed read stops the run.
  const roundSummary = (await loadLineupRoundSummaries(leagueId, now)).find(
    (summary) => summary.round === round
  );
  // Byes, injuries and form. Each is best effort: without it the default still fills by position.
  const fixtureResult = await loadRoundPlayerFixtures({
    aflRound: roundSummary?.aflRound ?? null,
    season: roundSummary?.seasonYear ?? undefined,
    players: roster,
  }).catch(() => ({ ok: false as const }));
  const fixturesByPlayerId = fixtureResult.ok
    ? fixtureResult.fixturesByPlayerId
    : new Map<string, RoundPlayerFixture>();
  // The injury list is not league- or season-scoped: every league reads the same snapshot.
  const [sourcePlayers, injuryFor] = await Promise.all([
    listLatestSeasonStatPlayers(roster.map((player) => player.playerId)).catch(
      (error: unknown): SourcePlayer[] => {
        logger.warn('Default lineups: player stats unavailable', { leagueId, error });
        return [];
      }
    ),
    loadInjuryLookup({ prisma: client, now, logContext: { leagueId, scope: 'default lineups' } }),
  ]);
  let scores = new Map<string, number>();
  try {
    scores = scoreRosterPlayers({
      sourcePlayers,
      roster,
      categoriesJson: league.categoriesJson,
      categoryDirectionsJson: league.settings.categoryDirectionsJson,
    });
  } catch (error) {
    logger.warn('Default lineups: player stats unavailable', { leagueId, error });
  }

  const locksByGame = rules.lockPolicy === 'INDIVIDUAL_GAME_START';
  const readIds = new Set(roster.map((player) => player.playerId));
  const createFor = (memberId: string) =>
    client.$transaction(async (tx): Promise<boolean> => {
      await lockLeagueRowOrBusy(tx, leagueId, INTERACTIVE_LEAGUE_LOCK.waitMs);
      // A save or another run may have stored one while this one read its feeds; theirs wins.
      const saved = await tx.leagueLineup.findUnique({
        where: { leagueId_seasonId_memberId_round: { leagueId, seasonId, memberId, round } },
        select: { id: true, _count: { select: { players: true } } },
      });
      if (saved && saved._count.players > 0) return false;

      const currentRows = await tx.leagueRosterPlayer.findMany({
        where: { leagueId, memberId },
        select: { playerId: true, acquiredBy: true, acquiredAt: true },
      });
      const elsewhere = await findPlayersInOtherLineups(tx, {
        leagueId,
        seasonId,
        round,
        memberId,
        playerIds: currentRows.map((row) => row.playerId),
      });
      const takenIds = new Set(elsewhere.map((player) => player.playerId));
      const eligibleIds = new Set(
        currentRows
          .filter((row) => {
            if (takenIds.has(row.playerId)) return false;
            if (SQUAD_BUILDING.includes(row.acquiredBy)) return true;
            const pickBy = lastPickAt(
              roundSummary,
              locksByGame,
              fixturesByPlayerId.get(row.playerId)
            );
            return !pickBy || row.acquiredAt <= pickBy;
          })
          .map((row) => row.playerId)
      );
      const nobodyToPlay = () => {
        // Without the game times, who joined too late is a guess, so nobody forfeits on it. Nor on a
        // squad that has grown since it was read: the next run sees the new player.
        const allRead = currentRows.every((row) => readIds.has(row.playerId));
        if (allRead && currentRows.length > 0 && (fixtureResult.ok || !locksByGame)) {
          nobodyEligible?.add(memberId);
        }
        return false;
      };
      if (eligibleIds.size === 0) return nobodyToPlay();

      const previous = await tx.leagueLineup.findFirst({
        where: { leagueId, seasonId, memberId, round: { lt: round } },
        orderBy: { round: 'desc' },
        include: { players: true, autosubs: true },
      });
      const { assignments } = buildDefaultLineup({
        spots,
        players: toAutoFillPlayers({
          roster: roster.filter((player) => eligibleIds.has(player.playerId)),
          fixturesByPlayerId,
          injuryFor,
          scores,
          now,
          ignoreGameStarts: true,
        }),
        previous: lineupBeforeAutosubs(previous)
          .filter((player) => player.slot !== 'BENCH')
          .map((player) => ({
            playerId: player.playerId,
            slot: player.slot as AutoFillSpot['slot'],
            slotIndex: player.slotIndex,
          })),
      });
      if (assignments.length === 0) return nobodyToPlay();

      const players = {
        create: assignments.map((assignment) => ({
          playerId: assignment.playerId,
          slot: assignment.slot,
          slotIndex: assignment.slotIndex,
        })),
      };
      if (saved) await tx.leagueLineup.update({ where: { id: saved.id }, data: { players } });
      else await tx.leagueLineup.create({ data: { leagueId, seasonId, memberId, round, players } });
      return true;
    }, INTERACTIVE_LEAGUE_LOCK.transaction);

  const memberIdsWithSquad = new Set(roster.map((player) => player.memberId));
  let created = 0;
  try {
    for (const memberId of missing) {
      if (memberIdsWithSquad.has(memberId) && (await createFor(memberId))) created += 1;
    }
  } catch (error) {
    if (!(error instanceof LeagueBusyError)) throw error;
    logger.info('Default lineups: league busy, the rest wait for the next run', {
      leagueId,
      round,
    });
  }
  return created;
}

/** A team with no saved lineup for a round that has not started. */
export interface UnsavedLineupTarget {
  leagueId: string;
  seasonId: string;
  seasonYear: number | null;
  memberId: string;
  round: number;
  aflRound: number | null;
  categoriesJson: unknown;
  settings: {
    lineupSlotsJson: unknown;
    competitionRulesJson: unknown;
    categoryDirectionsJson: unknown;
  };
}

/**
 * How many on-field spots each team's default lineup fills, by member id: the team My Team shows a
 * coach who has not saved one. Nothing is stored. Every read covers all the teams at once, so a
 * coach in many leagues costs the same few queries.
 */
export async function countDefaultStarters(
  targets: readonly UnsavedLineupTarget[],
  now = new Date(),
  client: DefaultLineupClient = prisma
): Promise<Map<string, number>> {
  const starters = new Map<string, number>();
  if (targets.length === 0) return starters;

  const statSeasons = listStatSeasons();
  // Awaited below, where a failure is handled; this keeps an earlier failure here from being unhandled.
  statSeasons.catch(() => undefined);
  const [rosterRows, previousLineups, injuryFor] = await Promise.all([
    client.leagueRosterPlayer.findMany({
      where: { memberId: { in: targets.map((target) => target.memberId) } },
      include: { player: true },
    }),
    client.leagueLineup.findMany({
      where: {
        OR: targets.map(({ leagueId, seasonId, memberId, round }) => ({
          leagueId,
          seasonId,
          memberId,
          round: { lt: round },
        })),
      },
      orderBy: { round: 'desc' },
      distinct: ['memberId'],
      include: { players: true, autosubs: true },
    }),
    loadInjuryLookup({ prisma: client, now, logContext: { scope: 'default lineup counts' } }),
  ]);
  const roster = rosterRows.map((row) => ({
    memberId: row.memberId,
    playerId: row.playerId,
    name: row.player.name,
    club: row.player.club,
    position: row.player.position,
  }));

  // One read per AFL round; most leagues play the same one.
  const aflRoundKey = (target: UnsavedLineupTarget) => `${target.seasonYear}:${target.aflRound}`;
  const targetByAflRound = new Map(targets.map((target) => [aflRoundKey(target), target]));
  const [sourcePlayers, fixtures] = await Promise.all([
    listLatestSeasonStatPlayers(
      [...new Set(roster.map((player) => player.playerId))],
      statSeasons
    ).catch((error: unknown): SourcePlayer[] => {
      logger.warn('Default lineup counts: player stats unavailable', { error });
      return [];
    }),
    Promise.all(
      [...targetByAflRound].map(async ([key, target]) => {
        const result = await loadRoundPlayerFixtures({
          aflRound: target.aflRound,
          season: target.seasonYear ?? undefined,
          players: roster,
        }).catch(() => ({ ok: false as const }));
        return [key, result.ok ? result.fixturesByPlayerId : new Map()] as const;
      })
    ),
  ]);
  const fixturesByAflRound = new Map<string, Map<string, RoundPlayerFixture>>(fixtures);

  for (const target of targets) {
    const squad = roster.filter((player) => player.memberId === target.memberId);
    const previous = previousLineups.find((lineup) => lineup.memberId === target.memberId);
    const { assignments } = buildDefaultLineup({
      spots: buildLineupSpots(
        normalizeLineupSlots(target.settings.lineupSlotsJson),
        normalizeCompetitionRules(target.settings.competitionRulesJson, 'goals').interchangeSlots
      ),
      players: toAutoFillPlayers({
        roster: squad,
        fixturesByPlayerId: fixturesByAflRound.get(aflRoundKey(target)) ?? new Map(),
        injuryFor,
        scores: scoreRosterPlayers({
          sourcePlayers,
          roster: squad,
          categoriesJson: target.categoriesJson,
          categoryDirectionsJson: target.settings.categoryDirectionsJson,
        }),
        now,
      }),
      previous: normalizeLegacyBenchAssignments(lineupBeforeAutosubs(previous)),
    });
    starters.set(
      target.memberId,
      assignments.filter((assignment) => isCountedSlot(assignment.slot)).length
    );
  }
  return starters;
}
