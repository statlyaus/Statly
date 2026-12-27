import type { LeagueLineupSlot, Prisma } from '@prisma/client';

import { positionSuitsSlot } from '@/lib/leagues/lineupAutoFill';
import { prisma } from '@/lib/prisma';
import { SCHEDULED_GAME_LENGTH_MS } from '@/server/etl/missingAflResults';

import { currentFixtureRoundWhere, requireActiveSeasonId } from './activeSeason';
import { normalizeCompetitionRules } from './competitionRules';
import {
  clubKey,
  isLineupPlayerLocked,
  isRoundLineupLocked,
  loadRoundClubStarts,
  loadRoundPlayerGameStarts,
  resolveRoundLockAt,
  resolveStartUnknownHeldPlayerIds,
} from './lineupService';
import { nextChangeOnClock } from './moveTimingGuard';

/**
 * A player whose AFL game has started in the league's round in progress cannot be dropped, traded
 * or picked up as a free agent until the round ends (owner decisions 2026-11-08 and 2026-11-11). The lock comes from the official fixture
 * start times, the same source lineup locks use, never from a lineup row's lazily stamped
 * `lockedAt`.
 *
 * A postponed AFL match can leave a round open after a later one has started. That earlier round
 * holds only the players of a match being played now. A move also takes the player out of his old
 * team's lineup there, unless his match in it has started: those points stay with the old team.
 */

export interface LockedPlayer {
  playerId: string;
  name: string;
  /** Held only by a postponed match of an earlier round, so he is free once that match is over. */
  untilGameEnds?: true;
}

/** What has happened in one open round behind the newest started one, by club (`clubKey`). */
export interface EarlierRoundGames {
  round: number;
  /** Clubs whose match in that round has started, finished or not. */
  startedClubs: ReadonlySet<string>;
  /** Clubs whose match in that round is being played now. */
  playingClubs: ReadonlySet<string>;
}

/** What a move takes from its lock check into its transaction. */
export interface MoveTiming {
  /** For the lineup cleanup of the same move. */
  earlierRounds: EarlierRoundGames[];
  /**
   * The next round lock, round start or match start, on this process's clock. Once the
   * transaction holds the League row, `hasMoveTimingExpired` refuses the move if it has passed.
   */
  validUntil: Date | null;
}

export type EarlierRoundGamesResult = ({ ok: true } & MoveTiming) | { ok: false; error: string };

export type PlayerMoveLockResult =
  ({ ok: true; lockedPlayers: LockedPlayer[] } & MoveTiming) | { ok: false; error: string };

type RoundWindow = {
  round: number;
  status: string;
  startsAt: Date | null;
  endsAt: Date | null;
};

function isPlayableRound(round: RoundWindow): boolean {
  return round.status !== 'NO_MATCHUP';
}

/** The highest-numbered playable round that has started, finished or not. */
function findNewestStartedRound<T extends RoundWindow>(
  rounds: readonly T[],
  now: Date
): (T & { startsAt: Date }) | null {
  return (
    rounds
      .filter(
        (round): round is T & { startsAt: Date } =>
          isPlayableRound(round) && round.startsAt !== null && round.startsAt <= now
      )
      .sort((left, right) => right.round - left.round)[0] ?? null
  );
}

/** The rounds a later one has overtaken while they were still open (a postponed match). */
function findEarlierOpenRounds<T extends RoundWindow>(rounds: readonly T[], now: Date): T[] {
  const newest = findNewestStartedRound(rounds, now);
  if (!newest) return [];
  return rounds.filter(
    (round) => isPlayableRound(round) && round.status !== 'FINAL' && round.round < newest.round
  );
}

/** The newest started round, unless it is finalized or past its end; never an older open one. */
export function findRoundInProgress<T extends RoundWindow>(
  rounds: readonly T[],
  now: Date
): T | null {
  const newest = findNewestStartedRound(rounds, now);
  if (!newest || newest.status === 'FINAL') return null;
  return newest.endsAt && newest.endsAt <= now ? null : newest;
}

/** The first round whose lineups can still change: the round in progress, else the next to start. */
export function findFirstOpenRound(rounds: readonly RoundWindow[], now: Date): number | null {
  const inProgress = findRoundInProgress(rounds, now);
  if (inProgress) return inProgress.round;
  const newest = findNewestStartedRound(rounds, now);
  const upcoming = rounds
    .filter((round) => isPlayableRound(round) && (!newest || round.round > newest.round))
    .sort((left, right) => left.round - right.round)[0];
  return upcoming?.round ?? null;
}

type FixtureRound = RoundWindow & {
  aflRound: number | null;
  season: { year: number | null } | null;
  /** When the round's whole lineup locks; null when players lock one by one. */
  lockAt: Date | null;
};

async function loadFixtureRounds(leagueId: string): Promise<FixtureRound[]> {
  const settings = await prisma.leagueSettings.findFirst({
    where: { league: { id: leagueId } },
    select: { competitionRulesVersion: true, competitionRulesJson: true },
  });
  if (!settings || settings.competitionRulesVersion < 1) return [];

  const rounds = await prisma.leagueCompetitionRound.findMany({
    where: currentFixtureRoundWhere({
      leagueId,
      seasonId: await requireActiveSeasonId(prisma, leagueId),
      fixtureVersion: settings.competitionRulesVersion,
    }),
    select: {
      round: true,
      aflRound: true,
      status: true,
      startsAt: true,
      endsAt: true,
      lockedAt: true,
      fallbackLockAt: true,
      season: { select: { year: true } },
    },
  });
  const rules = normalizeCompetitionRules(settings.competitionRulesJson, 'goals');
  return rounds.map((round) => ({
    ...round,
    lockAt: round.lockedAt ?? resolveRoundLockAt(rules, round),
  }));
}

/**
 * A match of an earlier round is being played for a game's length from its start, so one that has
 * finished holds nobody while another match of its round is still to come. A club with no known
 * start has not started.
 */
async function readEarlierRoundGames(
  rounds: readonly FixtureRound[],
  now: Date,
  nowTakenAt: number
): Promise<EarlierRoundGamesResult> {
  const earlierRounds: EarlierRoundGames[] = [];
  const changes = rounds.filter(isPlayableRound).flatMap((round) => [round.startsAt, round.lockAt]);
  for (const round of findEarlierOpenRounds(rounds, now)) {
    const timing = await loadRoundClubStarts({
      aflRound: round.aflRound,
      season: round.season?.year ?? undefined,
    });
    if (!timing.ok) return timing;
    changes.push(...timing.startsByClub.values());
    const started = [...timing.startsByClub].filter(([, startsAt]) => startsAt <= now);
    const isPlaying = (startsAt: Date) =>
      now.getTime() - startsAt.getTime() < SCHEDULED_GAME_LENGTH_MS;
    earlierRounds.push({
      round: round.round,
      startedClubs: new Set(started.map(([club]) => club)),
      playingClubs: new Set(
        started.filter(([, startsAt]) => isPlaying(startsAt)).map(([club]) => club)
      ),
    });
  }
  return { ok: true, earlierRounds, validUntil: nextChangeOnClock(changes, now, nowTakenAt) };
}

/**
 * Reads match timing, so run it before the transaction that moves a player. Pass `nowTakenAt`
 * (`Date.now()` when `now` was taken) if other work ran since.
 */
export async function loadEarlierRoundGames(
  leagueId: string,
  now: Date,
  nowTakenAt = Date.now()
): Promise<EarlierRoundGamesResult> {
  return readEarlierRoundGames(await loadFixtureRounds(leagueId), now, nowTakenAt);
}

/** Run it before the transaction that moves the players; `nowTakenAt` as `loadEarlierRoundGames`. */
export async function findPlayersLockedForMove({
  leagueId,
  playerIds,
  now = new Date(),
  nowTakenAt = Date.now(),
}: {
  leagueId: string;
  playerIds: readonly string[];
  now?: Date;
  nowTakenAt?: number;
}): Promise<PlayerMoveLockResult> {
  const uniquePlayerIds = [...new Set(playerIds)];
  if (uniquePlayerIds.length === 0) {
    return { ok: true, lockedPlayers: [], earlierRounds: [], validUntil: null };
  }

  const rounds = await loadFixtureRounds(leagueId);
  const earlier = await readEarlierRoundGames(rounds, now, nowTakenAt);
  if (!earlier.ok) return earlier;
  const { earlierRounds } = earlier;
  let { validUntil } = earlier;
  const round = findRoundInProgress(rounds, now);
  if (!round && earlierRounds.every((games) => games.playingClubs.size === 0)) {
    return { ok: true, lockedPlayers: [], earlierRounds, validUntil };
  }

  const players = await prisma.player.findMany({
    where: { id: { in: uniquePlayerIds } },
    select: { id: true, name: true, club: true },
  });
  const lockedPlayerIds = new Set<string>();
  const playingEarlierIds = new Set(
    players
      .filter(({ club }) =>
        earlierRounds.some((games) => club && games.playingClubs.has(clubKey(club)))
      )
      .map((player) => player.id)
  );
  if (round) {
    const timing = await loadRoundPlayerGameStarts({
      aflRound: round.aflRound,
      season: round.season?.year ?? undefined,
      players: players.map((player) => ({ playerId: player.id, club: player.club })),
    });
    if (!timing.ok) return { ok: false, error: timing.error };
    for (const playerId of resolveStartUnknownHeldPlayerIds(timing, round, now)) {
      lockedPlayerIds.add(playerId);
    }
    for (const [playerId, startsAt] of timing.gameStartsByPlayerId) {
      if (isLineupPlayerLocked(startsAt, now)) lockedPlayerIds.add(playerId);
    }
    const nextGame = nextChangeOnClock(timing.gameStartsByPlayerId.values(), now, nowTakenAt);
    if (nextGame && (!validUntil || nextGame < validUntil)) validUntil = nextGame;
  }
  const lockedPlayers = players
    .filter((player) => lockedPlayerIds.has(player.id) || playingEarlierIds.has(player.id))
    .map((player) => ({
      playerId: player.id,
      name: player.name,
      ...(lockedPlayerIds.has(player.id) ? {} : { untilGameEnds: true as const }),
    }));
  return { ok: true, lockedPlayers, earlierRounds, validUntil };
}

export function describeLockedPlayers(
  lockedPlayers: readonly LockedPlayer[],
  move: 'moved' | 'picked up' | 'dropped' = 'moved'
): string {
  if (lockedPlayers.length === 1) {
    const [{ name, untilGameEnds }] = lockedPlayers as [LockedPlayer];
    return `${name}'s game has started; he can be ${move} after ${untilGameEnds ? 'it' : 'the round'} ends.`;
  }
  const names = lockedPlayers.map((player) => player.name);
  const list = `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  const until = lockedPlayers.every((player) => player.untilGameEnds)
    ? 'those games end'
    : 'the round ends';
  return `Games have started for ${list}; they can be ${move} after ${until}.`;
}

type LineupCleanupDb = Pick<
  Prisma.TransactionClient,
  'league' | 'leagueSettings' | 'leagueCompetitionRound' | 'leagueLineupPlayer' | 'player'
>;

/**
 * Removes players who just left a member's roster from that member's open lineups, from the round in
 * progress onward. Scored rounds and rounds whose whole lineup has locked (the Thursday lock or a
 * round deadline) are history and stay as they are.
 *
 * The move's own lock check has already refused a player whose match in the round in progress has
 * started, so a row's `lockedAt` is not read here: after a postponement it keeps the match's old
 * start time. In an earlier round still open behind the newest one, only a player whose match there
 * has not started is removed. Pass the `earlierRounds` and `now` of the move's lock check.
 */
export async function removePlayersFromOpenLineups(
  tx: LineupCleanupDb,
  input: {
    leagueId: string;
    memberId: string;
    playerIds: readonly string[];
    earlierRounds: readonly EarlierRoundGames[];
    now?: Date;
  }
): Promise<number> {
  const { leagueId, memberId } = input;
  if (input.playerIds.length === 0) return 0;

  const open = await findOpenLineupRounds(tx, leagueId, input.now ?? new Date());
  const lineup = { leagueId, seasonId: open.seasonId, memberId, lockedAt: null };
  let count = 0;
  if (open.fromRound !== null) {
    const removed = await tx.leagueLineupPlayer.deleteMany({
      where: {
        ...open.changeableRow,
        playerId: { in: [...input.playerIds] },
        lineup: { ...lineup, round: { gte: open.fromRound, notIn: open.lockedRounds } },
      },
    });
    count += removed.count;
  }

  const earlier = input.earlierRounds.filter((games) => open.earlierRounds.includes(games.round));
  if (earlier.length === 0) return count;
  const players = await tx.player.findMany({
    where: { id: { in: [...input.playerIds] } },
    select: { id: true, club: true },
  });
  for (const games of earlier) {
    const waiting = players.filter(({ club }) => !club || !games.startedClubs.has(clubKey(club)));
    const removed = await tx.leagueLineupPlayer.deleteMany({
      where: {
        playerId: { in: waiting.map((player) => player.id) },
        lineup: { ...lineup, round: games.round },
      },
    });
    count += removed.count;
  }
  return count;
}

/**
 * Puts `incomingPlayerId` in the slot `outgoingPlayerId` held in a member's open lineups,
 * from the round in progress onward (a Bloodsucker bite, BR-25). Scored rounds and rounds whose
 * whole lineup has locked stay as they are. Run it before the roster swap, which then finds
 * nothing of the outgoing player to remove there; in an earlier open round the swap only removes him
 * and nobody takes his slot.
 *
 * A lineup save only lets a player into a DEF, MID, RUC or FWD slot he is listed for, and scoring
 * trusts the saved slot. So an incoming player who is not listed for the slot is left out of that
 * lineup (the slot is empty and he is on the bench for the manager to place) rather than scored in
 * a position he cannot play (#1343). Returns the rows he took over.
 */
export async function replacePlayerInOpenLineups(
  tx: LineupCleanupDb,
  input: {
    leagueId: string;
    memberId: string;
    outgoingPlayerId: string;
    incomingPlayerId: string;
    now?: Date;
  }
): Promise<number> {
  const open = await findOpenLineupRounds(tx, input.leagueId, input.now ?? new Date());
  if (open.fromRound === null) return 0;

  const rows = await tx.leagueLineupPlayer.findMany({
    where: {
      ...open.changeableRow,
      playerId: input.outgoingPlayerId,
      lineup: {
        leagueId: input.leagueId,
        seasonId: open.seasonId,
        memberId: input.memberId,
        round: { gte: open.fromRound, notIn: open.lockedRounds },
        lockedAt: null,
      },
    },
    select: { id: true, slot: true },
  });
  if (rows.length === 0) return 0;

  const incoming = await tx.player.findUnique({
    where: { id: input.incomingPlayerId },
    select: { position: true },
  });
  const suits = (row: { slot: LeagueLineupSlot }) =>
    positionSuitsSlot(incoming?.position ?? null, row.slot);
  const idsOf = (wanted: boolean) => rows.filter((row) => suits(row) === wanted).map((r) => r.id);

  const replaced = await tx.leagueLineupPlayer.updateMany({
    where: { id: { in: idsOf(true) } },
    data: { playerId: input.incomingPlayerId, lockedAt: null },
  });
  await tx.leagueLineupPlayer.deleteMany({ where: { id: { in: idsOf(false) } } });
  return replaced.count;
}

/**
 * The active season, the first round whose lineups can still change (null when none can), the later
 * rounds whose whole lineup has already locked (a lineup save refuses them, so they keep their
 * rows), and the rounds still open behind the newest started one that have not locked as a whole.
 */
async function findOpenLineupRounds(
  tx: LineupCleanupDb,
  leagueId: string,
  now: Date
): Promise<{
  seasonId: string;
  fromRound: number | null;
  lockedRounds: number[];
  earlierRounds: number[];
  /** With no published fixture nothing says a stamped lock is out of date, so it stands. */
  changeableRow: { lockedAt?: null };
}> {
  const [seasonId, settings] = await Promise.all([
    requireActiveSeasonId(tx, leagueId),
    tx.leagueSettings.findFirst({
      where: { league: { id: leagueId } },
      select: { competitionRulesVersion: true, competitionRulesJson: true },
    }),
  ]);
  const everyLineup = {
    seasonId,
    fromRound: 1,
    lockedRounds: [],
    earlierRounds: [],
    changeableRow: { lockedAt: null },
  };
  if (!settings || settings.competitionRulesVersion < 1) return everyLineup;
  const rounds = await tx.leagueCompetitionRound.findMany({
    where: currentFixtureRoundWhere({
      leagueId,
      seasonId,
      fixtureVersion: settings.competitionRulesVersion,
    }),
    select: {
      round: true,
      status: true,
      startsAt: true,
      endsAt: true,
      lockedAt: true,
      fallbackLockAt: true,
    },
  });
  // No fixture is published (a new season, or one that was withdrawn): every lineup can change.
  if (rounds.length === 0) return everyLineup;
  const fromRound = findFirstOpenRound(rounds, now);
  const rules = normalizeCompetitionRules(settings.competitionRulesJson, 'goals');
  const isLocked = (round: (typeof rounds)[number]) => isRoundLineupLocked(rules, round, now);
  return {
    seasonId,
    fromRound,
    lockedRounds: rounds
      .filter((round) => fromRound !== null && round.round >= fromRound && isLocked(round))
      .map((round) => round.round),
    earlierRounds: findEarlierOpenRounds(rounds, now)
      .filter((round) => !isLocked(round))
      .map((round) => round.round),
    changeableRow: {},
  };
}
