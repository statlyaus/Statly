/**
 * The Gauntlet's rules: one pool a season, one club a round, win or draw to stay in. Pure, and
 * derived on read like every other tipping score, so until the result is announced a corrected match
 * plays the season again and a deleted account drops out of it. An announced result never changes
 * (gauntletResult.ts). The rules are written in docs/domain/tipping.md.
 */
import type { TippingFixtureRow } from './fixture';
import type { GauntletOutcome, GauntletResult } from './gauntletView';
import { resultFor, resultIndex, type TippingResult } from './scoring';

/** How long a started match with no result keeps its round in play; after that its result is late. */
const RESULT_WAIT_MS = 6 * 3_600_000;

export interface StoredGauntletPick {
  readonly round: number;
  readonly matchUid: string;
  readonly pickedClub: string;
}

export interface GauntletMatch extends TippingFixtureRow {
  readonly started: boolean;
  /** Its clubs can still be picked. A match called off before its start is neither started nor open. */
  readonly open: boolean;
  readonly abandoned: boolean;
  readonly score: { readonly home: number; readonly away: number } | null;
}

export interface GauntletRound {
  readonly round: number;
  /** Earliest first. */
  readonly matches: readonly GauntletMatch[];
  readonly firstStart: Date;
  readonly started: boolean;
}

export interface GauntletSeason {
  readonly now: Date;
  /** Counted rounds only, in order. */
  readonly rounds: readonly GauntletRound[];
  readonly clubs: ReadonlySet<string>;
}

/** One player's counted round. */
export interface PlayedRound {
  readonly round: number;
  readonly outcome: GauntletOutcome;
  readonly club: string | null;
  /** The match the pick is on now; null with no pick, or when the club has none left. */
  readonly match: GauntletMatch | null;
  /** Points won or lost by; 0 for a draw, null with no result. */
  readonly margin: number | null;
  /** When the last match they can pick from starts; null when they have picked or cannot. */
  readonly pickBy: Date | null;
  /** Nothing that happens in the round can change how it went, short of a corrected result. */
  readonly settled: boolean;
}

export interface GauntletPlayer {
  readonly userId: string;
  /** Every counted round up to the one they went out in, or the one that decided the Gauntlet. */
  readonly history: readonly PlayedRound[];
  readonly outRound: number | null;
  readonly margin: number;
  readonly roundsSurvived: number;
}

export interface GauntletPool {
  readonly players: readonly GauntletPlayer[];
  /** How many entered. An announced result keeps counting players whose account is gone. */
  readonly entrants: number;
  readonly leftAfter: readonly { readonly round: number; readonly left: number }[];
  readonly decided: {
    readonly round: number;
    readonly how: GauntletResult['how'];
    readonly winnerIds: readonly string[];
    /** Who the win was between: everyone still in, or everyone who went out in that round. */
    readonly contenderIds: readonly string[];
  } | null;
  /**
   * The earliest round not over yet, and its matches with a late result that a player who could still
   * win has picked from. Nobody can win until each has a result or is recorded as abandoned.
   */
  readonly waitingOn: {
    readonly round: number;
    readonly matches: readonly GauntletMatch[];
  } | null;
}

const clubsIn = (fixture: readonly Pick<TippingFixtureRow, 'homeTeam' | 'awayTeam'>[]) =>
  new Set(fixture.flatMap((match) => [match.homeTeam, match.awayTeam]));

/**
 * The home and away rounds from Round 1. The fixture does not mark finals, which are numbered on
 * from the last round, so trailing rounds that too few clubs play in are taken as finals. The first
 * finals week can hold six matches; a bye round has at least seven.
 */
export function countedRounds(
  fixture: readonly Pick<TippingFixtureRow, 'round' | 'homeTeam' | 'awayTeam'>[]
): number[] {
  const most = clubsIn(fixture).size / 3;
  const matches = new Map<number, number>();
  for (const { round } of fixture) {
    if (round >= 1) matches.set(round, (matches.get(round) ?? 0) + 1);
  }
  const rounds = [...matches.keys()].sort((a, b) => a - b);
  while (rounds.length > 0 && matches.get(rounds.at(-1)!)! <= most) rounds.pop();
  return rounds;
}

/** Which week of the finals a round is, from 1, or null for a home and away round. */
export function finalsWeekOf(
  fixture: readonly Pick<TippingFixtureRow, 'round' | 'homeTeam' | 'awayTeam'>[],
  round: number
): number | null {
  const last = countedRounds(fixture).at(-1);
  return last !== undefined && round > last ? round - last : null;
}

/** The season as the rules see it at `now`. `fixture` is in start order (`loadSeasonFixture`). */
export function gauntletSeason(
  fixture: readonly TippingFixtureRow[],
  results: readonly TippingResult[],
  now: Date
): GauntletSeason {
  const index = resultIndex(results);
  const toMatch = (row: TippingFixtureRow): GauntletMatch => {
    const result = resultFor(index, row.matchUid);
    const started = row.startTimeUtc.getTime() <= now.getTime() || row.status !== 'scheduled';
    // Read by club name, so a result stored with the clubs swapped still lines up.
    const points = (club: string) =>
      result?.homeClub === club
        ? result.homePoints
        : result?.awayClub === club
          ? result.awayPoints
          : null;
    const home = points(row.homeTeam);
    const away = points(row.awayTeam);
    return {
      ...row,
      started,
      open: !started && !result,
      abandoned: result?.status === 'ABANDONED',
      score: result?.status === 'FINAL' && home !== null && away !== null ? { home, away } : null,
    };
  };
  return {
    now,
    clubs: clubsIn(fixture),
    rounds: countedRounds(fixture).map((round) => {
      const matches = fixture.filter((row) => row.round === round).map(toMatch);
      return {
        round,
        matches,
        firstStart: matches[0].startTimeUtc,
        started: matches.some((match) => match.started),
      };
    }),
  };
}

/** The match a stored pick is on: its own row, else its club's match in the round. */
export function pickedMatch(round: GauntletRound, pick: StoredGauntletPick): GauntletMatch | null {
  return (
    round.matches.find((match) => match.matchUid === pick.matchUid) ??
    round.matches.find(
      (match) => match.homeTeam === pick.pickedClub || match.awayTeam === pick.pickedClub
    ) ??
    null
  );
}

/** Once every club has been used, they all come back. */
function markUsed(used: Set<string>, club: string, season: GauntletSeason): void {
  used.add(club);
  if (used.size === season.clubs.size) used.clear();
}

const keepsClub = (entry: PlayedRound) => entry.outcome !== 'void' && entry.outcome !== 'moved';
const isOut = (entry: PlayedRound) => entry.outcome === 'lost' || entry.outcome === 'missed';

function playRound(
  round: GauntletRound,
  pick: StoredGauntletPick | undefined,
  used: ReadonlySet<string>
): PlayedRound {
  const match = pick ? pickedMatch(round, pick) : null;
  if (pick && match) {
    const lead = match.score
      ? (match.score.home - match.score.away) * (match.homeTeam === pick.pickedClub ? 1 : -1)
      : null;
    const outcome = match.abandoned
      ? 'void'
      : lead !== null
        ? lead > 0
          ? 'won'
          : lead < 0
            ? 'lost'
            : 'drew'
        : match.started
          ? 'pending'
          : 'open';
    return {
      round: round.round,
      outcome,
      club: pick.pickedClub,
      match,
      margin: lead === null ? null : Math.abs(lead),
      pickBy: null,
      settled: round.started && outcome !== 'pending' && outcome !== 'open',
    };
  }
  const usable = round.matches.filter(
    ({ abandoned, homeTeam, awayTeam }) =>
      !abandoned && (!used.has(homeTeam) || !used.has(awayTeam))
  );
  const pickBy = usable.filter((option) => option.open).at(-1)?.startTimeUtc ?? null;
  return {
    round: round.round,
    // A pick whose match left the round never knocks anyone out: the fixture does not say when it
    // moved, so there is no telling whether they had time to pick again.
    outcome: pick ? 'moved' : pickBy ? 'none' : usable.length > 0 ? 'missed' : 'idle',
    club: pick?.pickedClub ?? null,
    match: null,
    margin: null,
    pickBy,
    settled: round.started && !pickBy,
  };
}

function playRounds(season: GauntletSeason, picks: readonly StoredGauntletPick[]): PlayedRound[] {
  const pickFor = new Map(picks.map((pick) => [pick.round, pick]));
  const used = new Set<string>();
  const history: PlayedRound[] = [];
  for (const round of season.rounds) {
    const entry = playRound(round, pickFor.get(round.round), used);
    history.push(entry);
    if (isOut(entry)) break;
    if (entry.club && keepsClub(entry)) markUsed(used, entry.club, season);
  }
  return history;
}

function toPlayer(userId: string, history: readonly PlayedRound[]): GauntletPlayer {
  return {
    userId,
    history,
    outRound: history.find(isOut)?.round ?? null,
    margin: history.reduce(
      (sum, entry) => sum + (entry.outcome === 'won' ? (entry.margin ?? 0) : 0),
      0
    ),
    roundsSurvived: history.filter((entry) => entry.settled && !isOut(entry)).length,
  };
}

const awaitingResult = (match: GauntletMatch) => match.started && !match.abandoned && !match.score;
const withinResultWait = (match: GauntletMatch, now: Date) =>
  now.getTime() - match.startTimeUtc.getTime() < RESULT_WAIT_MS;
/** Started so long ago that it is no longer "on now", and still has no result. */
export const isResultLate = (match: GauntletMatch, now: Date): boolean =>
  awaitingResult(match) && !withinResultWait(match, now);

/**
 * A player is in the pool when they have a pick for the first counted round, which can only be saved
 * before that round's first match starts.
 */
function playGauntletPlayers(
  season: GauntletSeason,
  entries: readonly { readonly userId: string; readonly picks: readonly StoredGauntletPick[] }[]
): GauntletPlayer[] {
  const first = season.rounds[0]?.round;
  return entries
    .filter((entry) => entry.picks.some((pick) => pick.round === first))
    .map((entry) => toPlayer(entry.userId, playRounds(season, entry.picks)));
}

/**
 * Plays the whole pool. `playedThrough` is the last round that was over with a player who has since
 * been deleted: those rounds were played, so one player left before it goes on to the end of it.
 */
export function playGauntlet(
  season: GauntletSeason,
  entries: readonly { readonly userId: string; readonly picks: readonly StoredGauntletPick[] }[],
  playedThrough = 0
): GauntletPool {
  const players = playGauntletPlayers(season, entries);
  const leftAfter: { round: number; left: number }[] = [];
  let contenders = players;
  let waitingOn: GauntletPool['waitingOn'] = null;
  for (const [index, { round, matches }] of season.rounds.entries()) {
    // A player still in has played every round so far, so their history has this one.
    if (contenders.length === 0 || !contenders.every((player) => player.history[index].settled)) {
      const late = matches.filter(
        (match) =>
          isResultLate(match, season.now) &&
          contenders.some((player) => player.history[index].match === match)
      );
      if (late.length > 0) waitingOn = { round, matches: late };
      break;
    }
    const left = contenders.filter((player) => !isOut(player.history[index]));
    leftAfter.push({ round, left: left.length });
    const how =
      left.length === 1
        ? round < playedThrough
          ? null
          : 'last-in'
        : left.length === 0
          ? 'margin'
          : index === season.rounds.length - 1
            ? 'season-end'
            : null;
    if (how) {
      // Nothing after the deciding round counts, for anyone.
      const final = players.map((player) =>
        toPlayer(player.userId, player.history.slice(0, index + 1))
      );
      const contenderIds = (left.length > 0 ? left : contenders).map((player) => player.userId);
      const between = final.filter((player) => contenderIds.includes(player.userId));
      const best = Math.max(...between.map((player) => player.margin));
      const winnerIds = between
        .filter((player) => player.margin === best)
        .map((player) => player.userId);
      return {
        players: final,
        entrants: players.length,
        leftAfter,
        decided: { round, how, winnerIds, contenderIds },
        waitingOn: null,
      };
    }
    contenders = left;
  }
  return { players, entrants: players.length, leftAfter, decided: null, waitingOn };
}

/** What is stored of an announced result, besides the season it was decided on. */
export interface AnnouncedResult {
  readonly entrants: number;
  /** Every round played; the last one decided it. */
  readonly leftAfter: GauntletPool['leftAfter'];
  readonly winners: readonly {
    readonly id: string;
    /** Null once the account is deleted. */
    readonly userId: string | null;
    readonly margin: number;
    readonly roundsSurvived: number;
  }[];
}

/** How many went into the deciding round, and how many came out of it. */
export function decidingRound({ entrants, leftAfter }: Omit<AnnouncedResult, 'winners'>) {
  return { before: leftAfter.at(-2)?.left ?? entrants, left: leftAfter.at(-1)?.left ?? entrants };
}

/** Stands in for the user id of a winner whose account is gone. No account has an id like it. */
const DELETED_WINNER = 'deleted-winner:';
export const isDeletedWinner = (userId: string): boolean => userId.startsWith(DELETED_WINNER);

/**
 * The pool of an announced result. `season` is the one stored with it, so everyone's rounds come out
 * as they did then. The winners and counts are read, never worked out again: a winner whose account
 * is gone stays first with no picks, and any other deleted player only leaves the list.
 */
export function announcedPool(
  season: GauntletSeason,
  entries: readonly { readonly userId: string; readonly picks: readonly StoredGauntletPick[] }[],
  { entrants, leftAfter, winners }: AnnouncedResult
): GauntletPool {
  const round = leftAfter.at(-1)!.round;
  const { left } = decidingRound({ entrants, leftAfter });
  const how = left === 1 ? 'last-in' : left === 0 ? 'margin' : 'season-end';
  const played = { ...season, rounds: season.rounds.filter((counted) => counted.round <= round) };
  const present = playGauntletPlayers(played, entries);
  const gone = winners
    .filter((winner) => !present.some((player) => player.userId === winner.userId))
    .map(({ id, margin, roundsSurvived }): GauntletPlayer => ({
      userId: `${DELETED_WINNER}${id}`,
      history: [],
      outRound: how === 'margin' ? round : null,
      margin,
      roundsSurvived,
    }));
  const players = [...present, ...gone];
  return {
    players,
    entrants,
    leftAfter,
    decided: {
      round,
      how,
      winnerIds: players
        .filter(
          (player) =>
            isDeletedWinner(player.userId) ||
            winners.some((winner) => winner.userId === player.userId)
        )
        .map((player) => player.userId),
      contenderIds: players
        .filter((player) => player.outRound === (how === 'margin' ? round : null))
        .map((player) => player.userId),
    },
    waitingOn: null,
  };
}

/**
 * The other round that already uses `club` in the same run through the clubs as `round`, or null.
 * Picks made ahead count here, and only here: reading a player's rounds never holds a club used
 * twice against them.
 */
export function clubConflict(
  season: GauntletSeason,
  picks: readonly StoredGauntletPick[],
  round: number,
  club: string
): number | null {
  const kept = season.rounds.flatMap((counted) => {
    if (counted.round === round) return [{ round, club }];
    const pick = picks.find((stored) => stored.round === counted.round);
    const match = pick && pickedMatch(counted, pick);
    return match && !match.abandoned ? [{ round: counted.round, club: pick.pickedClub }] : [];
  });
  const used = new Set<string>();
  let run = 0;
  const runs = kept.map((pick) => {
    const own = { ...pick, run };
    markUsed(used, pick.club, season);
    if (used.size === 0) run += 1;
    return own;
  });
  const ownRun = runs.find((pick) => pick.round === round)?.run;
  return (
    runs.find((pick) => pick.club === club && pick.run === ownRun && pick.round !== round)?.round ??
    null
  );
}

/** How many clubs a player has left after these rounds. */
export function clubsLeft(season: GauntletSeason, history: readonly PlayedRound[]): number {
  const used = new Set<string>();
  for (const entry of history) {
    if (entry.club && keepsClub(entry)) markUsed(used, entry.club, season);
  }
  return season.clubs.size - used.size;
}

/**
 * The round the Gauntlet is on. A round stays in play while a match in it is to start before the
 * next round does, or started recently and has no result; a result that never arrives cannot hold
 * the page. For a player still in (pass their history), it is the earliest started round they can
 * still pick in, if there is one.
 */
export function roundInPlay(
  season: GauntletSeason,
  history: readonly PlayedRound[] = []
): GauntletRound | null {
  const { rounds, now } = season;
  const owed = rounds.find((round, index) => round.started && history[index]?.pickBy);
  if (owed) return owed;
  const latest = rounds.map((round) => round.started).lastIndexOf(true);
  if (latest === -1) return rounds[0] ?? null;
  const next = rounds[latest + 1];
  if (!next) return rounds[latest];
  const holds = rounds[latest].matches.some((match) =>
    match.started
      ? awaitingResult(match) && withinResultWait(match, now)
      : match.open && match.startTimeUtc.getTime() < next.firstStart.getTime()
  );
  return holds ? rounds[latest] : next;
}
