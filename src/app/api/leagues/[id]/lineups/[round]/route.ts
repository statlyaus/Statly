import { clubRecordFor, loadClubSeasonRecords } from '@/server/leagues/noLosersScreens';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { withJsonError } from '@/lib/apiResponse';
import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { loadInjuryLookup } from '@/server/injuries/injuryListReadModel';
import { normalizeCategoryDirections } from '@/server/leagues/categoryDirections';
import { normalizeCompetitionRules } from '@/server/leagues/competitionRules';
import { buildDefaultLineup, type AutoFillSpot } from '@/lib/leagues/lineupAutoFill';
import {
  buildLineupSpots,
  ensureDefaultLineups,
  parseLeagueCategories,
  scoreRosterPlayers,
  toAutoFillPlayers,
} from '@/server/leagues/defaultLineups';
import { normalizeLineupSlots } from '@/server/leagues/lineupSettings';
import { buildLeagueStandings } from '@/server/leagues/standingsReadModel';
import {
  createSetupLineupRoundContext,
  loadLineupRoundSummaries,
  loadMemberLineup,
  loadMemberLineupRoundContext,
  loadRoundPlayerFixtures,
  loadRoundPlayerGameStarts,
  normalizeLegacyBenchAssignments,
  resolveCurrentCompetitionRoundNumber,
  resolveNextEditableRoundNumber,
  resolveRequestedLineupRound,
  saveMemberLineup,
  synchronizeLineupPlayerLocks,
} from '@/server/leagues/lineupService';
import { getLeagueMembershipAccess } from '@/server/leagues/membership';
import { activeSeasonIdOf, currentFixtureMatchupWhere } from '@/server/leagues/activeSeason';
import { parseStoredCategoryRows } from '@/server/leagues/matchupReadModel';
import { isCountedSlot } from '@/server/leagues/matchupScoringEngine';
import { pooledRatio } from '@/lib/players/ratioStats';
import { categoryAggregation, FANTASY_CATEGORIES } from '@/types/fantasyCategories';
import { listLatestSeasonStatPlayers } from '@/server/players/playerPoolReadModel';
import { buildLeaguePlayerStatDatasetForTargets } from '@/server/players/readModels/leaguePlayerStatReadModel';
import { logoFramingFields, TEAM_SYMBOL_FRAMING_SELECT } from '@/lib/teamSymbol';

async function resolveRoundNumber(leagueId: string, round: string): Promise<number | null> {
  const resolvedRound =
    round === 'next'
      ? await resolveNextEditableRoundNumber(leagueId)
      : round === 'current'
        ? await resolveCurrentCompetitionRoundNumber(leagueId)
        : null;
  return resolveRequestedLineupRound({
    requestedRound: round,
    publishedCurrentRound: resolvedRound,
  });
}

function toIso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; round: string }> }
) {
  return withJsonError('Could not load lineup', async () => {
    const userId = await getAuthenticatedUserId(request);
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id, round } = await params;
    const access = await getLeagueMembershipAccess(id, userId);
    if (!access.isMember) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    const memberId = access.memberId;

    const roundNumber = await resolveRoundNumber(id, round);
    if (roundNumber === null) return NextResponse.json({ error: 'Invalid round' }, { status: 400 });

    const now = new Date();
    const [initialLineup, league, rosterPlayers, context, roundSummaries] = await Promise.all([
      loadMemberLineup({ leagueId: id, memberId, round: roundNumber }),
      prisma.league.findUnique({
        where: { id },
        include: { settings: true },
      }),
      prisma.leagueRosterPlayer.findMany({
        where: { leagueId: id, memberId },
        include: { player: true },
        orderBy: { createdAt: 'asc' },
      }),
      loadMemberLineupRoundContext({ leagueId: id, memberId, round: roundNumber }),
      loadLineupRoundSummaries(id, now),
    ]);
    if (!league?.settings) return NextResponse.json({ error: 'League not found' }, { status: 404 });
    const setupRequired = league.settings.competitionStatus === 'SETUP';
    const effectiveContext =
      context ?? (setupRequired ? createSetupLineupRoundContext(roundNumber) : null);

    // Once a round has started, an unsaved lineup becomes the default team for real, so locks,
    // autosubs and scoring all see the same lineup the manager saw.
    let lineup = initialLineup;
    const roundHasStarted = Boolean(
      effectiveContext?.source === 'PUBLISHED' &&
      (effectiveContext.lockState === 'LOCKED' ||
        (effectiveContext.startsAt && effectiveContext.startsAt <= now))
    );
    if (!lineup && roundHasStarted) {
      const created = await ensureDefaultLineups({
        leagueId: id,
        round: roundNumber,
        memberIds: [memberId],
        now,
      });
      if (created > 0)
        lineup = await loadMemberLineup({ leagueId: id, memberId, round: roundNumber });
    }

    const carriedLineup = lineup
      ? null
      : await prisma.leagueLineup.findFirst({
          where: {
            leagueId: id,
            seasonId: activeSeasonIdOf(league),
            memberId,
            round: { lt: roundNumber },
          },
          include: {
            players: {
              include: { player: true },
              orderBy: [{ slot: 'asc' }, { slotIndex: 'asc' }],
            },
          },
          orderBy: { round: 'desc' },
        });
    const rules = normalizeCompetitionRules(league.settings.competitionRulesJson, 'goals');
    const selectedLineup = lineup ?? carriedLineup;
    const normalizedPlayers = normalizeLegacyBenchAssignments(selectedLineup?.players ?? []);

    // Game times for the whole squad, so every player row can show its fixture and lock time.
    const timingPlayers = new Map<string, { playerId: string; club: string }>();
    for (const row of rosterPlayers) {
      timingPlayers.set(row.playerId, { playerId: row.playerId, club: row.player.club });
    }
    for (const player of normalizedPlayers) {
      timingPlayers.set(player.playerId, { playerId: player.playerId, club: player.player.club });
    }
    const loadTimingAndLocks = async () => {
      const timingResult =
        rules.lockPolicy === 'INDIVIDUAL_GAME_START'
          ? await loadRoundPlayerGameStarts({
              aflRound: effectiveContext?.aflRound ?? null,
              season: effectiveContext?.seasonYear ?? undefined,
              players: [...timingPlayers.values()],
            })
          : {
              ok: true as const,
              gameStartsByPlayerId: new Map<string, Date>(),
              timingStatus: 'AVAILABLE' as const,
            };
      const gameStartsByPlayerId = timingResult.ok
        ? timingResult.gameStartsByPlayerId
        : new Map<string, Date>();
      const effectiveLocksByPlayerId = !lineup
        ? new Map<string, Date>()
        : !timingResult.ok
          ? new Map(
              normalizedPlayers
                .filter((player) => player.lockedAt)
                .map((player) => [player.playerId, player.lockedAt as Date])
            )
          : await synchronizeLineupPlayerLocks({
              players: normalizedPlayers,
              gameStartsByPlayerId,
            });
      return { timingResult, gameStartsByPlayerId, effectiveLocksByPlayerId };
    };
    // Two groups, not one: together they would ask for more connections than a server's pool holds.
    const opponentMemberId = effectiveContext?.opponent?.id ?? null;
    const seasonId = activeSeasonIdOf(league);
    const loadOpponentStarters = async () => {
      if (!opponentMemberId || roundHasStarted) return [];
      const oppLineup =
        (await loadMemberLineup({
          leagueId: id,
          memberId: opponentMemberId,
          round: roundNumber,
        })) ??
        (await prisma.leagueLineup.findFirst({
          where: { leagueId: id, seasonId, memberId: opponentMemberId, round: { lt: roundNumber } },
          include: {
            players: {
              include: { player: true },
              orderBy: [{ slot: 'asc' }, { slotIndex: 'asc' }],
            },
          },
          orderBy: { round: 'desc' },
        }));
      return normalizeLegacyBenchAssignments(oppLineup?.players ?? []).filter((player) =>
        isCountedSlot(player.slot)
      );
    };
    const [
      { timingResult, gameStartsByPlayerId, effectiveLocksByPlayerId },
      fixtureResult,
      opponentStarters,
    ] = await Promise.all([
      // The lock write follows the timing read alone, so no other failed read stops it.
      loadTimingAndLocks(),
      // Fixture context for every squad row: AFL opponent, home or away, start time and byes.
      loadRoundPlayerFixtures({
        aflRound: effectiveContext?.aflRound ?? null,
        season: effectiveContext?.seasonYear ?? undefined,
        players: [...timingPlayers.values()],
      }).catch((error: unknown) => {
        logger.warn('Lineup round fixtures unavailable', {
          leagueId: id,
          round: roundNumber,
          error,
        });
        return { ok: false as const };
      }),
      loadOpponentStarters().catch((error: unknown) => {
        logger.warn('Opponent starter comparison unavailable', {
          leagueId: id,
          round: roundNumber,
          error,
        });
        return [];
      }),
    ]);
    const statPlayerIds = [
      ...new Set([
        ...rosterPlayers.map((row) => row.playerId),
        ...opponentStarters.map((row) => row.playerId),
      ]),
    ];
    const [clubRecords, standingRows, activeMembers, sourcePlayers, injuryFor, liveMatchup] =
      await Promise.all([
        // BR-42: a No Losers squad row also shows its club's season W-L-D, from stored results.
        league.settings.leagueFormat === 'NO_LOSERS'
          ? loadClubSeasonRecords(effectiveContext?.seasonYear ?? now.getFullYear()).catch(
              (error: unknown) => {
                logger.warn('No Losers club records unavailable', { leagueId: id, error });
                return null;
              }
            )
          : null,
        // Record and ladder position for this team and this round's opponent.
        prisma.leagueStanding.findMany({
          where: { leagueId: id, seasonId },
        }),
        prisma.leagueMember.findMany({
          where: { leagueId: id, isActive: true },
          select: {
            id: true,
            teamName: true,
            teamLogoUrl: true,
            ...TEAM_SYMBOL_FRAMING_SELECT,
            draftSlot: true,
          },
        }),
        listLatestSeasonStatPlayers(statPlayerIds).catch((error: unknown) => {
          logger.warn('Lineup player stats unavailable', { leagueId: id, error });
          return null;
        }),
        // The injury list is not league- or season-scoped: every league reads the same snapshot.
        loadInjuryLookup({
          prisma,
          now,
          logContext: { leagueId: id, round: roundNumber, scope: 'lineup page' },
        }),
        opponentMemberId && roundHasStarted
          ? prisma.leagueMatchup
              .findFirst({
                where: {
                  AND: [
                    currentFixtureMatchupWhere({
                      leagueId: id,
                      seasonId,
                      fixtureVersion: league.settings.competitionRulesVersion,
                    }),
                    {
                      round: roundNumber,
                      OR: [
                        { homeMemberId: memberId, awayMemberId: opponentMemberId },
                        { homeMemberId: opponentMemberId, awayMemberId: memberId },
                      ],
                    },
                  ],
                },
                include: { scores: true },
              })
              .catch((error: unknown) => {
                logger.warn('Lineup matchup comparison unavailable', {
                  leagueId: id,
                  round: roundNumber,
                  error,
                });
                return null;
              })
          : null,
      ]);
    const timingUnavailable = !timingResult.ok;
    const fixturesByPlayerId = fixtureResult.ok ? fixtureResult.fixturesByPlayerId : new Map();

    // Without official game times we cannot tell which players have started, so an in-progress
    // round is shown read-only rather than presented as unlocked.
    const roundNotStarted = Boolean(effectiveContext?.startsAt && effectiveContext.startsAt > now);
    const lockState =
      timingUnavailable && effectiveContext?.lockState === 'OPEN' && !roundNotStarted
        ? 'TIMING_UNAVAILABLE'
        : (effectiveContext?.lockState ?? null);

    const responsePlayers = normalizedPlayers.map((player) => ({
      ...player,
      lockedAt: lineup ? toIso(effectiveLocksByPlayerId.get(player.playerId)) : null,
    }));
    const responseLineup = selectedLineup
      ? {
          ...selectedLineup,
          lockedAt: lineup ? selectedLineup.lockedAt : null,
          players: responsePlayers,
        }
      : null;

    const ladder =
      standingRows.length > 0
        ? buildLeagueStandings({ members: activeMembers, standings: standingRows })
        : [];
    const describeTeam = (teamMemberId: string | null | undefined) => {
      if (!teamMemberId) return null;
      const member = activeMembers.find((entry) => entry.id === teamMemberId);
      if (!member) return null;
      const index = ladder.findIndex((row) => row.memberId === teamMemberId);
      const row = index >= 0 ? ladder[index] : null;
      return {
        memberId: member.id,
        teamName: member.teamName,
        logoUrl: member.teamLogoUrl,
        ...logoFramingFields(member),
        record: row ? { wins: row.wins, losses: row.losses, draws: row.draws } : null,
        rank: row ? index + 1 : null,
        teams: ladder.length || null,
      };
    };

    const categories = parseLeagueCategories(league.categoriesJson);
    const categoryDirections = normalizeCategoryDirections(
      categories,
      league.settings.categoryDirectionsJson
    );
    let playerStats: ReturnType<typeof buildLeaguePlayerStatDatasetForTargets> | null = null;
    let scores = new Map<string, number>();
    let matchupComparison: {
      mode: 'open' | 'live';
      opponentName: string;
      bothForfeited?: boolean;
      categories: Array<{
        key: (typeof categories)[number];
        label: string;
        shortLabel: string;
        direction: 'HIGH_WINS' | 'LOW_WINS';
        yourValue: number | null;
        opponentValue: number | null;
        result?: 'won' | 'lost' | 'drawn' | 'pending';
      }>;
    } | null = null;
    if (sourcePlayers) {
      try {
        scores = scoreRosterPlayers({
          sourcePlayers,
          roster: rosterPlayers.map((row) => ({
            playerId: row.playerId,
            name: row.player.name,
            club: row.player.club,
          })),
          categoriesJson: league.categoriesJson,
          categoryDirectionsJson: league.settings.categoryDirectionsJson,
        });
        playerStats = buildLeaguePlayerStatDatasetForTargets(
          sourcePlayers,
          rosterPlayers.map((row) => ({
            id: row.playerId,
            name: row.player.name,
            club: row.player.club,
          })),
          { categories, categoryDirections }
        );
        if (!roundHasStarted && effectiveContext?.opponent && opponentStarters.length > 0) {
          const oppStats = buildLeaguePlayerStatDatasetForTargets(
            sourcePlayers,
            opponentStarters.map((row) => ({
              id: row.playerId,
              name: row.player.name,
              club: row.player.club,
            })),
            { categories, categoryDirections }
          );
          if (oppStats.columns.length > 0) {
            matchupComparison = {
              mode: 'open',
              opponentName: effectiveContext.opponent.teamName,
              categories: oppStats.columns.map((column) => {
                const aggregation = categoryAggregation(column.key);
                let opponentValue: number | null = null;
                if (aggregation.kind === 'ratio') {
                  let numerator = 0;
                  let denominator = 0;
                  for (const starter of opponentStarters) {
                    const input = oppStats.playersById[starter.playerId]?.ratioInputs?.[column.key];
                    if (!input || input.denominator <= 0) continue;
                    numerator += input.numerator;
                    denominator += input.denominator;
                  }
                  opponentValue = pooledRatio({ numerator, denominator }, aggregation.scale);
                } else if (column.format !== 'percentage') {
                  let total = 0;
                  let counted = 0;
                  for (const starter of opponentStarters) {
                    const value = oppStats.playersById[starter.playerId]?.values[column.key];
                    if (typeof value === 'number' && Number.isFinite(value)) {
                      total += value;
                      counted += 1;
                    }
                  }
                  opponentValue = counted > 0 ? total : null;
                }
                return {
                  key: column.key,
                  label: column.label,
                  shortLabel: column.shortLabel,
                  direction: column.direction,
                  yourValue: null,
                  opponentValue,
                };
              }),
            };
          }
        }
      } catch (error) {
        logger.warn('Lineup player stats unavailable', { leagueId: id, error });
      }
    }
    if (roundHasStarted && effectiveContext?.opponent && liveMatchup) {
      const scoreRow =
        liveMatchup.scores.find((score) => score.memberId === liveMatchup.homeMemberId) ??
        liveMatchup.scores[0];
      const storedRows = parseStoredCategoryRows(scoreRow?.categoriesJson);
      if (storedRows.length > 0) {
        const storedByKey = new Map(storedRows.map((row) => [row.category, row]));
        const isHome = liveMatchup.homeMemberId === memberId;
        const bothForfeited = storedRows.some((row) => row.forfeit === 'both');
        matchupComparison = {
          mode: 'live',
          opponentName: effectiveContext.opponent.teamName,
          ...(bothForfeited ? { bothForfeited: true } : {}),
          categories: categories.map((key) => {
            const row = storedByKey.get(key);
            const meta = FANTASY_CATEGORIES[key];
            const result = !row
              ? ('pending' as const)
              : row.forfeit === 'both'
                ? ('lost' as const)
                : row.winner === 'draw'
                  ? ('drawn' as const)
                  : (isHome && row.winner === 'home') || (!isHome && row.winner === 'away')
                    ? ('won' as const)
                    : ('lost' as const);
            return {
              key,
              label: meta?.label ?? key,
              shortLabel: meta?.shortLabel ?? meta?.abbrev ?? key,
              direction: row?.direction ?? categoryDirections[key] ?? 'HIGH_WINS',
              yourValue: row ? (isHome ? row.homeValue : row.awayValue) : null,
              opponentValue: row ? (isHome ? row.awayValue : row.homeValue) : null,
              result,
            };
          }),
        };
      }
    }

    // No saved lineup: offer the default the team will get if the manager changes nothing, so
    // they only need to confirm changes. It is saved for real when the round starts.
    const lineupSlots = normalizeLineupSlots(league.settings.lineupSlotsJson);
    const defaultLineup = lineup
      ? null
      : buildDefaultLineup({
          spots: buildLineupSpots(lineupSlots, rules.interchangeSlots),
          players: toAutoFillPlayers({
            roster: rosterPlayers.map((row) => ({
              playerId: row.playerId,
              name: row.player.name,
              position: row.player.position,
            })),
            fixturesByPlayerId,
            injuryFor,
            scores,
            now,
          }),
          previous: normalizedPlayers.map((player) => ({
            playerId: player.playerId,
            slot: player.slot as AutoFillSpot['slot'],
            slotIndex: player.slotIndex,
          })),
        });
    const lineupPlayers = defaultLineup
      ? defaultLineup.assignments.map((assignment) => ({ ...assignment, lockedAt: null }))
      : responsePlayers;

    const playerNameById = new Map<string, string>();
    for (const row of rosterPlayers) {
      playerNameById.set(row.playerId, row.player.name);
    }
    for (const player of normalizedPlayers) {
      if (player.player?.name) {
        playerNameById.set(player.playerId, player.player.name);
      }
    }
    const autosubs = (lineup?.autosubs ?? []).map((sub) => ({
      id: sub.id,
      outgoingPlayerId: sub.outgoingPlayerId,
      outgoingPlayerName: playerNameById.get(sub.outgoingPlayerId) ?? null,
      replacementPlayerId: sub.replacementPlayerId,
      replacementPlayerName: playerNameById.get(sub.replacementPlayerId) ?? null,
      outgoingSlot: sub.outgoingSlot,
      outgoingSlotIndex: sub.outgoingSlotIndex,
      interchangeSlotIndex: sub.interchangeSlotIndex,
      reason: sub.reason,
      resolvedAt: sub.resolvedAt.toISOString(),
    }));

    const describePlayer = (row: {
      playerId: string;
      player: { name: string; position: string | null; club: string };
    }) => ({
      playerId: row.playerId,
      name: row.player.name,
      position: row.player.position,
      club: row.player.club,
      gameStartsAt: toIso(
        gameStartsByPlayerId.get(row.playerId) ?? fixturesByPlayerId.get(row.playerId)?.startsAt
      ),
      opponent: fixturesByPlayerId.get(row.playerId)?.opponent ?? null,
      isHome: fixturesByPlayerId.get(row.playerId)?.isHome ?? null,
      bye: fixturesByPlayerId.get(row.playerId)?.bye ?? false,
      ...(clubRecords ? { clubRecord: clubRecordFor(clubRecords, row.player.club) } : {}),
      // Shown for every listed player, including a `TEST` listing that does not bench him.
      injury: injuryFor(row),
    });
    const rosterIds = new Set(rosterPlayers.map((row) => row.playerId));

    const data = {
      lineup: responseLineup,
      players: lineupPlayers,
      autosubs,
      defaultSource: defaultLineup?.source ?? null,
      requestedRound: roundNumber,
      savedRound: lineup?.round ?? null,
      carriedFromRound: carriedLineup?.round ?? null,
      timingStatus: timingUnavailable ? ('UNAVAILABLE' as const) : timingResult.timingStatus,
      rosterPlayers: rosterPlayers.map(describePlayer),
      // Locked in this round's lineup, then left the squad: they keep their spot in it.
      departedPlayers: normalizedPlayers
        .filter(
          (player) =>
            ((lineup && lockState === 'LOCKED') || effectiveLocksByPlayerId.has(player.playerId)) &&
            !rosterIds.has(player.playerId)
        )
        .map(describePlayer),
      team: describeTeam(memberId),
      opponentTeam: describeTeam(effectiveContext?.opponent?.id),
      rounds: roundSummaries.map((summary) => ({
        ...summary,
        startsAt: toIso(summary.startsAt),
        endsAt: toIso(summary.endsAt),
        lockAt: toIso(summary.lockAt),
      })),
      categories,
      playerStats,
      matchupComparison,
      lineupSlots,
      interchangeSlots: rules.interchangeSlots,
      lockPolicy: rules.lockPolicy,
      setupRequired,
      canManageCompetition: access.canManage,
      context: effectiveContext
        ? {
            ...effectiveContext,
            lockState,
            startsAt: toIso(effectiveContext.startsAt),
            fallbackLockAt: toIso(effectiveContext.fallbackLockAt),
            lockAt: toIso(effectiveContext.lockAt),
          }
        : null,
    };
    return NextResponse.json(
      { success: true, data },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  });
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; round: string }> }
) {
  return withJsonError('Could not save lineup', async () => {
    const userId = await getAuthenticatedUserId(request);
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id, round } = await params;
    const access = await getLeagueMembershipAccess(id, userId);
    if (!access.isMember) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const roundNumber = await resolveRoundNumber(id, round);
    if (roundNumber === null) return NextResponse.json({ error: 'Invalid round' }, { status: 400 });

    const body = (await request.json().catch(() => null)) as {
      players?: unknown;
      base?: unknown;
    } | null;
    if (!body || !Array.isArray(body.players)) {
      // An omitted list must never be read as "clear my lineup".
      return NextResponse.json(
        { error: 'Invalid lineup', details: ['Lineup payload must include a players list.'] },
        { status: 400 }
      );
    }
    const result = await saveMemberLineup({
      leagueId: id,
      memberId: access.memberId,
      round: roundNumber,
      players: body.players,
      base: body.base,
    });

    if (!result.ok) {
      const status =
        result.code === 'TIMING_UNAVAILABLE'
          ? 503
          : result.code === 'RETRY_REQUIRED' || result.code === 'LINEUP_CHANGED'
            ? 409
            : 400;
      return NextResponse.json(
        {
          error:
            result.code === 'TIMING_UNAVAILABLE' ? 'Lineup timing unavailable' : 'Invalid lineup',
          code: result.code,
          details: result.errors,
        },
        { status }
      );
    }

    return NextResponse.json({ success: true, data: result.data });
  });
}
