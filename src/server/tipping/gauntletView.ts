/**
 * What the Gauntlet page and the tip sheet's Gauntlet card are given. Types only, so client
 * components can import them. The rules are in `gauntletRules.ts` and docs/domain/tipping.md.
 */

/** How one player's counted round went. */
export type GauntletOutcome =
  /** No pick yet, and a match with a club they can use has still to start. */
  | 'none'
  /** Picked; the match has not started. */
  | 'open'
  /** The match has started and has no result yet. */
  | 'pending'
  | 'won'
  | 'drew'
  | 'lost'
  /** The last match started with no pick: out. */
  | 'missed'
  /** The match was abandoned: still in, club handed back. */
  | 'void'
  /** The club has no match left in this round: pick again, or stay in. */
  | 'moved'
  /** No pick, but none of the clubs they had left played this round: still in. */
  | 'idle';

export interface GauntletHistoryEntry {
  readonly round: number;
  readonly outcome: GauntletOutcome;
  readonly club: string | null;
  readonly opponent: string | null;
  /** Points won or lost by; 0 for a draw, null with no result. */
  readonly margin: number | null;
}

/** A pick on a match that has started. Picks on matches still to start never leave the server. */
export interface GauntletShownPick {
  readonly club: string;
  readonly opponent: string;
  readonly outcome: 'pending' | 'won' | 'drew' | 'lost' | 'void';
  readonly margin: number | null;
}

export interface GauntletPlayerRow {
  /** Position in the list, from 1. Players level on margin share it. */
  readonly rank: number;
  readonly name: string;
  readonly isYou: boolean;
  /** Total of their winning margins so far. */
  readonly margin: number;
  /** The round they went out in, or null while they are in (or if they never went out). */
  readonly outRound: number | null;
  /**
   * Their pick for `GauntletView.shownRound`: `hidden` covers both a pick on a match still to start
   * and no pick at all; `missed` is only for a player who is out for not picking, and `no-match`
   * for one who stays in because no match is left for their pick or their clubs. Once `finished`, it is their last pick instead (from the round they went out in, or the deciding round if they
   * never did), and null when they had none that was played.
   */
  readonly pick: GauntletShownPick | 'hidden' | 'missed' | 'no-match' | null;
}

export interface GauntletMatchOption {
  readonly matchUid: string;
  readonly homeTeam: string;
  readonly awayTeam: string;
  readonly venue: string;
  readonly startTimeUtc: string;
  readonly started: boolean;
  readonly homeUsedInRound: number | null;
  readonly awayUsedInRound: number | null;
  /** This season's ladder place and record, or null before the season has results. */
  readonly homeLadder: GauntletLadderSpot | null;
  readonly awayLadder: GauntletLadderSpot | null;
  /** The final score, or null while there is no result. */
  readonly score: { readonly home: number; readonly away: number } | null;
  readonly abandoned: boolean;
}

export interface GauntletLadderSpot {
  readonly rank: number;
  readonly wins: number;
  readonly losses: number;
  readonly draws: number;
}

export interface GauntletWinner {
  readonly name: string;
  readonly isYou: boolean;
}

export interface GauntletResult {
  /** `last-in`: one player left. `margin`: everyone left went out together. `season-end`: several
   * were still in after the last home and away round. */
  readonly how: 'last-in' | 'margin' | 'season-end';
  /** The round that decided it. */
  readonly round: number;
  readonly winners: readonly GauntletWinner[];
  readonly margin: number;
  readonly roundsSurvived: number;
  /**
   * The winners' picks by round, one winner's only: the viewer's if they won, else the first's. Empty
   * when that winner has deleted their account.
   */
  readonly winnerHistory: readonly GauntletHistoryEntry[];
  /** How many went out in the deciding round (`margin`) or were still in (`season-end`). */
  readonly contenders: number;
  /** For an outright margin win: the next best player and how far behind they were. */
  readonly runnerUp: {
    readonly name: string;
    readonly isYou: boolean;
    readonly behind: number;
  } | null;
  /** For `last-in`: the last player to go out and how, when exactly one went out last. */
  readonly lastOut: {
    readonly name: string;
    readonly isYou: boolean;
    readonly club: string | null;
    readonly opponent: string | null;
    readonly margin: number | null;
  } | null;
}

/**
 * - `no-fixture`: the season's fixture is not loaded.
 * - `entry`: entries are open and the viewer has not picked.
 * - `in`: the viewer is entered and still in (before Round 1 starts too).
 * - `out`: the viewer went out.
 * - `closed`: the viewer never entered and entries have closed.
 * - `deciding`: a round has decided it and the result is not stored yet, so no winner is named.
 * - `finished`: the winner is announced, and that is final.
 */
export type GauntletPhase =
  'no-fixture' | 'entry' | 'in' | 'out' | 'closed' | 'deciding' | 'finished';

export interface GauntletCard {
  readonly season: number;
  readonly phase: GauntletPhase;
  /** The round in play for this viewer; null with no fixture. */
  readonly round: number | null;
  readonly entrants: number;
  readonly stillIn: number;
  readonly roundsSurvived: number;
  readonly pick: {
    readonly club: string;
    /** Null when the club has no match left in the round. */
    readonly startTimeUtc: string | null;
    readonly outcome: GauntletOutcome;
    readonly margin: number | null;
    /** The match started hours ago and still has no result, so it is not "on now". */
    readonly resultLate: boolean;
  } | null;
  /** When the viewer must have picked by for `round`; null once there is nothing left to pick. */
  readonly pickBy: string | null;
  /** The viewer's knockout, for `out` and `deciding`. */
  readonly out: GauntletHistoryEntry | null;
  readonly winners: readonly GauntletWinner[];
}

export interface GauntletView extends GauntletCard {
  /** The round the picker shows: `round`, or a later one the viewer opened to pick ahead. */
  readonly pickerRound: number | null;
  /** The counted round after `round`. */
  readonly nextRound: number | null;
  /** The counted round after `pickerRound`, so someone picking ahead can go on to the next. */
  readonly pickerNextRound: number | null;
  /** First match of the first counted round: when entries close. */
  readonly entriesClose: string | null;
  readonly firstRound: number | null;
  readonly lastRound: number | null;
  /** True from the first match of `round` starting until the page moves to the next round. */
  readonly roundUnderWay: boolean;
  /** The viewer's pick for `pickerRound` when that is a later round than `round`. */
  readonly aheadPick: { readonly club: string; readonly startTimeUtc: string | null } | null;
  /** The account has no name of its own yet, so the first pick asks for one. */
  readonly needsName: boolean;
  readonly margin: number;
  /** The viewer's place among players still in; null when they are not in. */
  readonly rank: number | null;
  readonly clubsLeft: number;
  readonly clubsTotal: number;
  readonly history: readonly GauntletHistoryEntry[];
  /** Players left after each round that is over, from `firstRound`; not the last while `deciding`. */
  readonly leftAfter: readonly { readonly round: number; readonly left: number }[];
  /** The round `players[].pick` is for; null before the first round starts. */
  readonly shownRound: number | null;
  /** Still in, by margin then name; once `finished`, everyone in final order. Capped at 200.
   * Empty while `deciding`. */
  readonly players: readonly GauntletPlayerRow[];
  readonly playersTotal: number;
  /** Players who went out in `round` so far. Capped at 200. Empty once it is decided. */
  readonly outThisRound: readonly GauntletPlayerRow[];
  readonly outThisRoundTotal: number;
  /** The matches with a late result that the whole Gauntlet waits on; null when none is. */
  readonly waitingOn: {
    readonly round: number;
    readonly matches: readonly {
      readonly homeTeam: string;
      readonly awayTeam: string;
      readonly startTimeUtc: string;
    }[];
  } | null;
  /** Matches of `pickerRound`, earliest first. */
  readonly matches: readonly GauntletMatchOption[];
  readonly result: GauntletResult | null;
}
