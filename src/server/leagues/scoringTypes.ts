import type { ForfeitSide } from '@/lib/leagues/forfeit';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';

export type LeagueScoringMode = 'H2H_EACH_CATEGORY' | 'H2H_MOST_CATEGORIES';
export type ActiveLineupSlot = 'FWD' | 'DEF' | 'MID' | 'RUC' | 'UTIL';
export type LeagueLineupSlot = ActiveLineupSlot | 'INTERCHANGE' | 'BENCH';
export type CategoryDirection = 'HIGH_WINS' | 'LOW_WINS';

export type LineupSlotSettings = Record<ActiveLineupSlot, number>;

/** A ratio category's round inputs, e.g. DE%'s effective disposals over disposals. */
export type RatioParts = { numerator: number; denominator: number };

export type CategoryScoreResult = {
  category: FantasyCategoryKey;
  /** Null when the side has no value, such as DE% for a team with no disposals. */
  homeValue: number | null;
  awayValue: number | null;
  /** Ratio categories only: each side's numerator and denominator, so a season can be pooled. */
  homeRatio?: RatioParts;
  awayRatio?: RatioParts;
  direction: CategoryDirection;
  /** `draw` when both sides forfeited, although neither gets a draw for it: see `forfeit`. */
  winner: 'home' | 'away' | 'draw';
  /** Set on every row of a forfeited matchup. The forfeiting side's value is null. */
  forfeit?: ForfeitSide;
};

export interface MatchupScoreResult {
  homeCategoryWins: number;
  awayCategoryWins: number;
  drawnCategories: number;
  /** Normally the other side's wins. When both sides forfeit, each loses every category. */
  homeCategoryLosses: number;
  awayCategoryLosses: number;
  homeMatchupWin: boolean;
  awayMatchupWin: boolean;
  /** Not always the other side's win: when both sides forfeit, both lose. */
  homeMatchupLoss: boolean;
  awayMatchupLoss: boolean;
  matchupDraw: boolean;
  forfeit?: ForfeitSide;
  categories: CategoryScoreResult[];
}
