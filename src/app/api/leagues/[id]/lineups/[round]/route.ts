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
import {
  buildDefaultLineup,
  scorePlayersByStats,
  type AutoFillSpot,
} from '@/lib/leagues/lineupAutoFill';
import { sumOnFieldAverages } from '@/lib/leagues/lineupTotals';
import {
  buildLineupSpots,
  ensureDefaultLineups,
  parseLeagueCategories,
  toAutoFillPlayers,
} from '@/server/leagues/defaultLineups';
import { lineupBeforeAutosubs } from '@/server/leagues/lineupBeforeAutosubs';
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
  type LineupRoundSummary,
} from '@/server/leagues/lineupService';
import { getLeagueMembershipAccess } from '@/server/leagues/membership';
import { activeSeasonIdOf, currentFixtureMatchupWhere } from '@/server/leagues/activeSeason';
import { describeLockedPlayers, findPlayersLockedForMove } from '@/server/leagues/playerMoveLock';
import {
  loadFinalizedCategoryTotals,
  loadLeagueMatchupReadModel,
  parseStoredCategoryRows,
} from '@/server/leagues/matchupReadModel';
import { isCountedSlot } from '@/server/leagues/matchupScoringEngine';
import { FANTASY_CATEGORIES } from '@/types/fantasyCategories';
import { listLatestSeasonStatPlayers } from '@/server/players/playerPoolReadModel';
import { buildLeaguePlayerStatDatasetForTargets } from '@/server/players/readModels/leaguePlayerStatReadModel';
import { logoFramingFields, TEAM_SYMBOL_FRAMING_SELECT } from '@/lib/teamSymbol';

async function resolveRoundNumber(
  leagueId: string,
  round: string,
  now = new Date(),
  roundSummaries?: readonly LineupRoundSummary[]
): Promise<number | null> {
  const resolvedRound =
    round === 'next'
      ? await resolveNextEditableRoundNumber(leagueId, now, roundSummaries)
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
    // `?memberId=` reads another team in the league. Every member may see every lineup, but looking
    // at one must never write to it.
    const memberId = request.nextUrl.searchParams.get('memberId') || access.memberId;
    const ownTeam = memberId === access.memberId;
    if (!ownTeam) {
      const viewed = await prisma.leagueMember.findFirst({
        where: { id: memberId, leagueId: id, isActive: true, status: 'ACTIVE' },
        select: { id: true },
      });
      if (!viewed) return NextResponse.json({ error: 'Team not found' }, { status: 404 });
    }

    const now = new Date();
    // "next" is picked from the same rounds the page lists, so they are read once for both.
    const nextSummaries = round === 'next' ? await loadLineupRoundSummaries(id, now) : undefined;
    const roundNumber = await resolveRoundNumber(id, round, now, nextSummaries);
    if (roundNumber === null) return NextResponse.json({ error: 'Invalid round' }, { status: 400 });

    const [initialLineup, league, rosterPlayers, context, roundSummaries] = await Promise.all([
      loadMemberLineup({ leagueId: id, memberId, round: roundNumber, persist: ownTeam }),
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
      nextSummaries ?? loadLineupRoundSummaries(id, now),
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
    if (!lineup && roundHasStarted && ownTeam) {
      const created = await ensureDefaultLineups({
        leagueId: id,
        round: roundNumber,
        memberIds: [memberId],
        now,
      });
      if (created > 0)
        lineup = await loadMemberLineup({ leagueId: id, memberId, round: roundNumber });
    }

    const seasonId = activeSeasonIdOf(league);
    // Set while there is still an opponent's team to preview: before the round starts.
    // The comparison is between the viewer and their opponent, so another team's page has none.
    const comparedOpponentId = ownTeam ? (effectiveContext?.opponent?.id ?? null) : null;
    const previewOpponentId = roundHasStarted ? null : comparedOpponentId;
    const [carriedLineup, opponentRoster] = await Promise.all([
      lineup
        ? null
        : prisma.leagueLineup.findFirst({
            where: { leagueId: id, seasonId, memberId, round: { lt: roundNumber } },
            include: {
              players: {
                include: { player: true },
                orderBy: [{ slot: 'asc' }, { slotIndex: 'asc' }],
              },
              autosubs: true,
            },
            orderBy: { round: 'desc' },
          }),
      previewOpponentId
        ? prisma.leagueRosterPlayer
            .findMany({
              where: { leagueId: id, memberId: previewOpponentId },
              include: { player: true },
            })
            .catch((error: unknown) => {
              logger.warn('Opponent squad unavailable', {
                leagueId: id,
                round: roundNumber,
                error,
              });
              return [];
            })
        : [],
    ]);
    const categories = parseLeagueCategories(league.categoriesJson);
    const categoryDirections = normalizeCategoryDirections(
      categories,
      league.settings.categoryDirectionsJson
    );
    const rules = normalizeCompetitionRules(
      league.settings.competitionRulesJson,
      categories[0] ?? 'goals'
    );
    const selectedLineup = lineup ?? carriedLineup;
    const normalizedPlayers = normalizeLegacyBenchAssignments(
      lineup ? lineup.players : lineupBeforeAutosubs(carriedLineup)
    );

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
              persist: ownTeam,
            });
      return { timingResult, gameStartsByPlayerId, effectiveLocksByPlayerId };
    };
    // Two groups, not one: together they would ask for more connections than a server's pool holds.
    const opponentMemberId = comparedOpponentId;
    // The opponent's lineup for this round and the one before it. Read directly: `loadMemberLineup`
    // rewrites old BENCH rows, and viewing your own team must never change someone else's.
    const loadOpponentLineups = async () => {
      if (!previewOpponentId) return [];
      return prisma.leagueLineup.findMany({
        where: {
          leagueId: id,
          seasonId,
          memberId: previewOpponentId,
          round: { lte: roundNumber },
        },
        include: { players: { include: { player: true } }, autosubs: true },
        orderBy: { round: 'desc' },
        take: 2,
      });
    };
    const [
      { timingResult, gameStartsByPlayerId, effectiveLocksByPlayerId },
      fixtureResult,
      opponentLineups,
    ] = await Promise.all([
      // The lock write follows the timing read alone, so no other failed read stops it.
      loadTimingAndLocks(),
      // Fixture context for every squad row: AFL opponent, home or away, start time and byes.
      loadRoundPlayerFixtures({
        aflRound: effectiveContext?.aflRound ?? null,
        season: effectiveContext?.seasonYear ?? undefined,
        players: [
          ...timingPlayers.values(),
          ...opponentRoster.map((row) => ({ playerId: row.playerId, club: row.player.club })),
        ],
      }).catch((error: unknown) => {
        logger.warn('Lineup round fixtures unavailable', {
          leagueId: id,
          round: roundNumber,
          error,
        });
        return { ok: false as const };
      }),
      loadOpponentLineups().catch((error: unknown) => {
        logger.warn('Opponent starter comparison unavailable', {
          leagueId: id,
          round: roundNumber,
          error,
        });
        return null;
      }),
    ]);
    // A saved lineup with nobody in it counts as not saved, as it does when the round starts.
    const opponentSavedStarters = opponentLineups
      ?.find((row) => row.round === roundNumber && row.players.length > 0)
      ?.players.filter((row) => isCountedSlot(row.slot as AutoFillSpot['slot']));
    const opponentPrevious = opponentLineups?.find((row) => row.round < roundNumber);
    // Who the opponent can field: the saved on-field players, or the squad a default is picked from.
    const opponentPlayers = opponentLineups ? (opponentSavedStarters ?? opponentRoster) : [];
    const statPlayerIds = [
      ...new Set([
        ...rosterPlayers.map((row) => row.playerId),
        ...opponentPlayers.map((row) => row.playerId),
      ]),
    ];
    const loadDropLocks = async () => {
      const lock = await findPlayersLockedForMove({
        leagueId: id,
        playerIds: rosterPlayers.map((row) => row.playerId),
        now,
      });
      if (!lock.ok) throw new Error(lock.error);
      return new Map(
        lock.lockedPlayers.map((player) => [
          player.playerId,
          describeLockedPlayers([player], 'dropped'),
        ])
      );
    };
    const [
      clubRecords,
      standingRows,
      tieBreakTotals,
      activeMembers,
      sourcePlayers,
      injuryFor,
      liveMatchup,
      dropLockedReasons,
    ] = await Promise.all([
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
      // Settles level teams, as on the Standings tab.
      loadFinalizedCategoryTotals(prisma, [
        {
          leagueId: id,
          seasonId,
          fixtureVersion: league.settings.competitionRulesVersion,
          category: rules.standingsTieBreakCategory,
        },
      ]),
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
      // A coach planning the next round can still have players in the round being played. Once
      // this round has started, its own game times lock them.
      roundHasStarted || !ownTeam
        ? null
        : loadDropLocks().catch((error: unknown) => {
            logger.warn('Lineup drop locks unavailable', { leagueId: id, error });
            return null;
          }),
    ]);
    // Nothing is stored until every player in the league is accounted for, so an unfinished matchup
    // takes the live score the Matchups page shows. It runs alone, because the loader's own reads
    // already fill the connection pool.
    const loadLiveCard = async () => {
      const model = await loadLeagueMatchupReadModel({
        leagueId: id,
        userId,
        round: roundNumber,
        canManage: false,
      });
      // The loader answers with the current round when it does not know this one, or with a bye.
      if (model?.round !== roundNumber) return null;
      return (
        model.matchups.find(
          (card) =>
            card.homeMember?.id === liveMatchup?.homeMemberId &&
            card.awayMember?.id === liveMatchup?.awayMemberId
        ) ?? null
      );
    };
    const liveCard =
      liveMatchup && liveMatchup.status !== 'FINAL'
        ? await loadLiveCard().catch((error: unknown) => {
            logger.warn('Live category scores unavailable', {
              leagueId: id,
              round: roundNumber,
              error,
            });
            return null;
          })
        : null;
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
        ? buildLeagueStandings({
            members: activeMembers,
            standings: standingRows,
            tieBreakCategoryTotalByMemberId: tieBreakTotals,
            tieBreakDirection: categoryDirections[rules.standingsTieBreakCategory],
          })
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

    const lineupSlots = normalizeLineupSlots(league.settings.lineupSlotsJson);
    const lineupSpots = buildLineupSpots(lineupSlots, rules.interchangeSlots);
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
        playerStats = buildLeaguePlayerStatDatasetForTargets(
          sourcePlayers,
          rosterPlayers.map((row) => ({
            id: row.playerId,
            name: row.player.name,
            club: row.player.club,
          })),
          { categories, categoryDirections }
        );
        scores = scorePlayersByStats(playerStats.columns, playerStats.playersById);
        if (effectiveContext?.opponent && opponentPlayers.length > 0) {
          const oppStats = buildLeaguePlayerStatDatasetForTargets(
            sourcePlayers,
            opponentPlayers.map((row) => ({
              id: row.playerId,
              name: row.player.name,
              club: row.player.club,
            })),
            { categories, categoryDirections }
          );
          // Not saved yet: a default team from their current squad. It is a preview: at the round
          // start the server scores every unsaved squad together, so a close call can differ.
          const opponentStarters =
            opponentSavedStarters ??
            buildDefaultLineup({
              spots: lineupSpots,
              players: toAutoFillPlayers({
                roster: opponentRoster.map((row) => ({
                  playerId: row.playerId,
                  name: row.player.name,
                  position: row.player.position,
                })),
                fixturesByPlayerId,
                injuryFor,
                scores: scorePlayersByStats(oppStats.columns, oppStats.playersById),
                now,
                ignoreGameStarts: true,
              }),
              previous: lineupBeforeAutosubs(opponentPrevious)
                .filter((player) => player.slot !== 'BENCH')
                .map((player) => ({
                  playerId: player.playerId,
                  slot: player.slot as AutoFillSpot['slot'],
                  slotIndex: player.slotIndex,
                })),
            }).assignments.filter((assignment) => isCountedSlot(assignment.slot));
          if (oppStats.columns.length > 0 && opponentStarters.length > 0) {
            const opponentTotals = sumOnFieldAverages(
              oppStats.columns,
              opponentStarters,
              oppStats.playersById
            );
            matchupComparison = {
              mode: 'open',
              opponentName: effectiveContext.opponent.teamName,
              categories: oppStats.columns.map((column, index) => ({
                key: column.key,
                label: column.label,
                shortLabel: column.shortLabel,
                direction: column.direction,
                yourValue: null,
                opponentValue: opponentTotals[index],
              })),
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
      const notStarted = liveCard?.status === 'SCHEDULED';
      // Only a provisional card has a live score; otherwise its rows are filled with zeros.
      const scoreRows: ReturnType<typeof parseStoredCategoryRows> = notStarted
        ? []
        : liveCard?.provisional
          ? liveCard.categoryRows
          : parseStoredCategoryRows(scoreRow?.categoriesJson);
      if (notStarted || scoreRows.length > 0) {
        const rowByKey = new Map(scoreRows.map((row) => [row.category, row]));
        const isHome = liveMatchup.homeMemberId === memberId;
        const bothForfeited = scoreRows.some((row) => row.forfeit === 'both');
        matchupComparison = {
          mode: 'live',
          opponentName: effectiveContext.opponent.teamName,
          ...(bothForfeited ? { bothForfeited: true } : {}),
          categories: categories.map((key) => {
            const row = rowByKey.get(key);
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
    const defaultLineup = lineup
      ? null
      : buildDefaultLineup({
          spots: lineupSpots,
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
            // Close to what the round start picks for them, which looking here does not save.
            ignoreGameStarts: !ownTeam,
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
      dropLockedReason: dropLockedReasons?.get(row.playerId) ?? null,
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
      canManageCompetition: ownTeam && access.canManage,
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
