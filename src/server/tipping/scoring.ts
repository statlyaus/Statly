/**
 * Tipping scores, derived on read from the fixture, the current official results and a tipster's
 * stored tips. Nothing here is persisted, so a corrected result re-scores every tipster the next
 * time a ladder is read. The rules are written in docs/domain/tipping.md.
 */
import { aflMatchJoinKey } from '@/server/etl/aflMatchJoinKey';

export type TippingMissedTipRule = 'AWAY' | 'HOME' | 'NONE';

export interface TippingRules {
  /** What a started match with no tip counts as. */
  readonly missedTip: TippingMissedTipRule;
  /** Extra points for a round where every played match was tipped right. */
  readonly perfectRoundBonus: number;
  /** Whether a tipster's once-per-season Joker doubles their round points. */
  readonly jokerEnabled?: boolean;
}

export const DEFAULT_TIPPING_RULES: TippingRules = { missedTip: 'AWAY', perfectRoundBonus: 0 };

export interface TippingFixtureMatch {
  readonly matchUid: string;
  readonly season: number;
  readonly round: number;
  readonly homeTeam: string;
  readonly awayTeam: string;
  readonly startTimeUtc: Date;
}

/** A current (`supersededById IS NULL`) row of `AflMatchResult`. */
export interface TippingResult {
  readonly matchUid: string;
  readonly homeClub: string;
  readonly awayClub: string;
  readonly homePoints: number | null;
  readonly awayPoints: number | null;
  readonly status: 'FINAL' | 'ABANDONED';
}

export interface StoredTip {
  readonly matchUid: string;
  readonly pickedClub: string;
  readonly margin: number | null;
}

export type TipOutcome = 'open' | 'pending' | 'correct' | 'wrong' | 'draw' | 'void' | 'missed';

export interface ScoredPick {
  readonly matchUid: string;
  readonly round: number;
  readonly homeTeam: string;
  readonly awayTeam: string;
  readonly startTimeUtc: Date;
  /** The tipped club, the club the missed-tip rule gave, or null. */
  readonly pickedClub: string | null;
  readonly margin: number | null;
  /** True when the missed-tip rule picked the club, not the tipster. */
  readonly auto: boolean;
  readonly locked: boolean;
  readonly outcome: TipOutcome;
  /** The winning club once a result is final; null for a draw, a void or no result. */
  readonly winner: string | null;
  readonly homePoints: number | null;
  readonly awayPoints: number | null;
}

export interface ScoredRound {
  readonly round: number;
  readonly picks: readonly ScoredPick[];
  /** The match this tipster's margin counts on (`tipsterMarginMatch`). */
  readonly marginMatchUid: string;
  readonly correct: number;
  readonly points: number;
  /** Null until the margin match has a final result. */
  readonly marginError: number | null;
  /** Every match has a final or abandoned result. */
  readonly complete: boolean;
  readonly perfect: boolean;
  /** True when the tipster's Joker doubled this round's points under the active rules. */
  readonly jokerApplied?: boolean;
}

export interface TipsterScore {
  readonly rounds: readonly ScoredRound[];
  readonly correct: number;
  readonly points: number;
  readonly marginError: number;
  readonly perfectRounds: number;
  readonly currentStreak: number;
  readonly bestStreak: number;
}

/** A stored fixture row, as `AflMatch` holds it. */
export interface StoredFixtureMatch extends TippingFixtureMatch {
  readonly status: 'scheduled' | 'in_progress' | 'final';
  readonly lastUpdatedAt: Date;
}

/**
 * The fixture rows still in the AFL's fixture. The fixture ETL only upserts (etl/fixtureStore.ts),
 * so a match moved to another round, or with home and away swapped, leaves its old row behind. The
 * ETL marks that row when it sees the move and `loadSeasonFixture` leaves it out; this catches one
 * it could not mark. Every refresh rewrites a started match from scheduled to in_progress, so a row still scheduled
 * after a later refresh of its season is one the source no longer lists. Of two rows for the same
 * clubs in the same round, the one written last stands.
 */
export function liveFixture<T extends StoredFixtureMatch>(rows: readonly T[]): T[] {
  const lastRefresh = new Map<number, number>();
  for (const row of rows) {
    lastRefresh.set(
      row.season,
      Math.max(lastRefresh.get(row.season) ?? 0, row.lastUpdatedAt.getTime())
    );
  }
  const newest = new Map<string, T>();
  for (const row of rows) {
    const refreshedAfterStart =
      (lastRefresh.get(row.season) ?? 0) > row.startTimeUtc.getTime() + 60_000;
    if (row.status === 'scheduled' && refreshedAfterStart) continue;
    const key = aflMatchJoinKey(row.matchUid) ?? row.matchUid;
    const current = newest.get(key);
    if (!current || current.lastUpdatedAt.getTime() < row.lastUpdatedAt.getTime())
      newest.set(key, row);
  }
  return rows.filter((row) => newest.get(aflMatchJoinKey(row.matchUid) ?? row.matchUid) === row);
}

function byStart(a: TippingFixtureMatch, b: TippingFixtureMatch): number {
  return (
    a.startTimeUtc.getTime() - b.startTimeUtc.getTime() || a.matchUid.localeCompare(b.matchUid)
  );
}

/** The round's margin match: its first by scheduled start, then by match id. */
export function marginMatchFor(
  roundMatches: readonly TippingFixtureMatch[]
): TippingFixtureMatch | null {
  return [...roundMatches].sort(byStart)[0] ?? null;
}

/**
 * Finds a tipster's tip for a live fixture row: the tip on that row, else one on a row for the same
 * clubs in the same round. A home and away swap makes the fixture ETL write a new row, and the tip
 * stays on the old one.
 */
export function tipLookup<T extends StoredTip>(
  tips: readonly T[]
): (matchUid: string) => T | undefined {
  const game = (matchUid: string) => aflMatchJoinKey(matchUid) ?? matchUid;
  const exact = new Map(tips.map((tip) => [tip.matchUid, tip]));
  const sameGame = new Map(tips.map((tip) => [game(tip.matchUid), tip]));
  return (matchUid) => exact.get(matchUid) ?? sameGame.get(game(matchUid));
}

/**
 * The match a tipster's margin counts on: the first match of the round carrying their stored
 * margin, else the round's margin match. A time change can make another match start first after a
 * margin is saved; the margin stays on the match it was saved on.
 */
export function tipsterMarginMatch(
  roundMatches: readonly TippingFixtureMatch[],
  tipOn: (matchUid: string) => StoredTip | undefined
): TippingFixtureMatch | null {
  const sorted = [...roundMatches].sort(byStart);
  return sorted.find((match) => tipOn(match.matchUid)?.margin != null) ?? sorted[0] ?? null;
}

/**
 * These tips with a margin whose match has left its round put on the round's margin match, because a
 * margin belongs to the round. It counts there only with the tipster's own tip on that match, and a
 * margin they have given on a match still in the round wins.
 */
export function carryMargins<T extends StoredTip>(
  tips: readonly T[],
  fixture: readonly TippingFixtureMatch[]
): readonly T[] {
  const live = new Set(fixture.map((match) => aflMatchJoinKey(match.matchUid)));
  const strays = tips
    .filter((tip) => tip.margin !== null && !live.has(aflMatchJoinKey(tip.matchUid)))
    .sort((a, b) => a.matchUid.localeCompare(b.matchUid));
  return strays.reduce<readonly T[]>((carried, stray) => {
    const [season, round] = aflMatchJoinKey(stray.matchUid)?.split('|').map(Number) ?? [];
    const matches = fixture.filter((match) => match.season === season && match.round === round);
    const tipOn = tipLookup(carried);
    if (matches.some((match) => tipOn(match.matchUid)?.margin != null)) return carried;
    const own = tipOn(marginMatchFor(matches)?.matchUid ?? '');
    return own
      ? carried.map((tip) => (tip === own ? { ...tip, margin: stray.margin } : tip))
      : carried;
  }, tips);
}

export function resultIndex(results: readonly TippingResult[]): Map<string, TippingResult> {
  const index = new Map<string, TippingResult>();
  for (const result of results) {
    const key = aflMatchJoinKey(result.matchUid);
    if (key) index.set(key, result);
  }
  return index;
}

export function resultFor(
  index: ReadonlyMap<string, TippingResult>,
  matchUid: string
): TippingResult | null {
  const key = aflMatchJoinKey(matchUid);
  return key ? (index.get(key) ?? null) : null;
}

type Decided =
  | { kind: 'none' }
  | { kind: 'void' }
  | { kind: 'draw'; homePoints: number; awayPoints: number }
  | { kind: 'won'; winner: string; margin: number; homePoints: number; awayPoints: number };

function decide(match: TippingFixtureMatch, result: TippingResult | null): Decided {
  if (!result) return { kind: 'none' };
  if (result.status === 'ABANDONED') return { kind: 'void' };
  if (result.homePoints === null || result.awayPoints === null) return { kind: 'none' };
  // Scores are read by club name, so a result stored with the clubs swapped still lines up.
  const pointsFor = (club: string): number | null =>
    result.homeClub === club
      ? result.homePoints
      : result.awayClub === club
        ? result.awayPoints
        : null;
  const homePoints = pointsFor(match.homeTeam);
  const awayPoints = pointsFor(match.awayTeam);
  if (homePoints === null || awayPoints === null) return { kind: 'none' };
  if (homePoints === awayPoints) return { kind: 'draw', homePoints, awayPoints };
  return {
    kind: 'won',
    winner: homePoints > awayPoints ? match.homeTeam : match.awayTeam,
    margin: Math.abs(homePoints - awayPoints),
    homePoints,
    awayPoints,
  };
}

function marginErrorFor(decided: Decided, pickedClub: string | null, predicted: number): number {
  if (decided.kind === 'draw') return predicted;
  if (decided.kind !== 'won') return 0;
  return pickedClub === decided.winner
    ? Math.abs(decided.margin - predicted)
    : decided.margin + predicted;
}

export function scoreTipster(input: {
  fixture: readonly TippingFixtureMatch[];
  results: readonly TippingResult[] | ReadonlyMap<string, TippingResult>;
  tips: readonly StoredTip[];
  rules: TippingRules;
  now: Date;
  jokerRound?: number | null;
}): TipsterScore {
  const { rules, now } = input;
  const index =
    input.results instanceof Map ? input.results : resultIndex(input.results as TippingResult[]);
  const tipOn = tipLookup(carryMargins(input.tips, input.fixture));

  const byRound = new Map<number, TippingFixtureMatch[]>();
  for (const match of input.fixture) {
    const list = byRound.get(match.round) ?? [];
    list.push(match);
    byRound.set(match.round, list);
  }

  const rounds: ScoredRound[] = [];
  const streakOutcomes: TipOutcome[] = [];

  for (const round of [...byRound.keys()].sort((a, b) => a - b)) {
    const matches = [...(byRound.get(round) ?? [])].sort(byStart);
    const marginMatch = tipsterMarginMatch(matches, tipOn) ?? matches[0];
    let correct = 0;
    let marginError: number | null = null;
    let complete = true;
    let anyPlayed = false;
    let allRight = true;

    const picks = matches.map((match): ScoredPick => {
      const locked = match.startTimeUtc.getTime() <= now.getTime();
      const tip = tipOn(match.matchUid);
      const validTip =
        tip && (tip.pickedClub === match.homeTeam || tip.pickedClub === match.awayTeam)
          ? tip
          : null;
      const decided = decide(match, resultFor(index, match.matchUid));
      const result = decided.kind === 'won' || decided.kind === 'draw' ? decided : null;
      const base = {
        matchUid: match.matchUid,
        round,
        homeTeam: match.homeTeam,
        awayTeam: match.awayTeam,
        startTimeUtc: match.startTimeUtc,
        locked,
        winner: decided.kind === 'won' ? decided.winner : null,
        homePoints: result?.homePoints ?? null,
        awayPoints: result?.awayPoints ?? null,
      };

      if (!locked) {
        complete = false;
        return {
          ...base,
          pickedClub: validTip?.pickedClub ?? null,
          margin: validTip?.margin ?? null,
          auto: false,
          outcome: 'open',
        };
      }

      const autoClub =
        rules.missedTip === 'AWAY'
          ? match.awayTeam
          : rules.missedTip === 'HOME'
            ? match.homeTeam
            : null;
      const pickedClub = validTip?.pickedClub ?? autoClub;
      const auto = !validTip && autoClub !== null;
      const margin = validTip?.margin ?? null;

      let outcome: TipOutcome;
      if (decided.kind === 'none') {
        complete = false;
        outcome = 'pending';
      } else if (decided.kind === 'void') {
        outcome = 'void';
      } else if (pickedClub === null) {
        outcome = 'missed';
      } else if (decided.kind === 'draw') {
        outcome = 'draw';
      } else {
        outcome = pickedClub === decided.winner ? 'correct' : 'wrong';
      }

      if (outcome === 'correct' || outcome === 'draw') correct += 1;
      if (
        outcome === 'correct' ||
        outcome === 'draw' ||
        outcome === 'wrong' ||
        outcome === 'missed'
      ) {
        anyPlayed = true;
        // An auto tip scores, but only a round the tipster tipped in full can be perfect.
        if (outcome === 'wrong' || outcome === 'missed' || auto) allRight = false;
        streakOutcomes.push(outcome);
      }
      if (match === marginMatch && (decided.kind === 'won' || decided.kind === 'draw')) {
        marginError = marginErrorFor(decided, pickedClub, margin ?? 0);
      }

      return { ...base, pickedClub, margin, auto, outcome };
    });

    const perfect = complete && anyPlayed && allRight;
    const basePoints = correct + (perfect ? rules.perfectRoundBonus : 0);
    const jokerApplied = Boolean(rules.jokerEnabled && input.jokerRound === round);
    rounds.push({
      round,
      picks,
      marginMatchUid: marginMatch.matchUid,
      correct,
      points: jokerApplied ? basePoints * 2 : basePoints,
      marginError,
      complete,
      perfect,
      ...(jokerApplied ? { jokerApplied: true } : {}),
    });
  }

  let run = 0;
  let bestStreak = 0;
  for (const outcome of streakOutcomes) {
    run = outcome === 'correct' || outcome === 'draw' ? run + 1 : 0;
    bestStreak = Math.max(bestStreak, run);
  }

  return {
    rounds,
    correct: rounds.reduce((sum, round) => sum + round.correct, 0),
    points: rounds.reduce((sum, round) => sum + round.points, 0),
    marginError: rounds.reduce((sum, round) => sum + (round.marginError ?? 0), 0),
    perfectRounds: rounds.filter((round) => round.perfect).length,
    currentStreak: run,
    bestStreak,
  };
}

export interface LadderInput {
  readonly userId: string;
  readonly name: string;
  readonly points: number;
  readonly correct: number;
  readonly marginError: number;
}

export type LadderRow<T extends LadderInput> = T & { readonly rank: number };

/** Most points first, then the lower margin error; a full tie shares the place (1, 2, 2, 4). */
export function buildLadder<T extends LadderInput>(rows: readonly T[]): LadderRow<T>[] {
  const sorted = [...rows].sort(
    (a, b) =>
      b.points - a.points ||
      a.marginError - b.marginError ||
      a.name.localeCompare(b.name, 'en-AU') ||
      a.userId.localeCompare(b.userId)
  );
  return sorted.map((row, position) => {
    let first = position;
    while (
      first > 0 &&
      sorted[first - 1].points === row.points &&
      sorted[first - 1].marginError === row.marginError
    ) {
      first -= 1;
    }
    return { ...row, rank: first + 1 };
  });
}
