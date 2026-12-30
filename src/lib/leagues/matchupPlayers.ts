/** Wording and category math about a matchup that the website and the app share. */

import { FANTASY_CATEGORIES, isFantasyCategoryKey } from '@/types/fantasyCategories';

interface LineupPlayer {
  slot: string;
  game?: { state: string };
}

export type ActiveSlotCounts = Partial<Record<'FWD' | 'DEF' | 'MID' | 'RUC' | 'UTIL', number>>;

export interface ManGamesSummary {
  startersCount: number;
  expectedStarters: number | null;
  gamesKnown: boolean;
  scheduledStarters: number;
  played: number;
  playing: number;
  toPlay: number;
  bye: number;
  empty: number;
  shortHanded: boolean;
}

const ACTIVE_SLOT_KEYS = ['FWD', 'DEF', 'MID', 'RUC', 'UTIL'] as const;
const PLAYED_STATES = new Set(['FINAL', 'RESULT_PENDING', 'ABANDONED']);
const REMAINING_STATES = new Set(['SCHEDULED', 'IN_PROGRESS']);

/** True when an active non-interchange starter's AFL game has not finished yet. */
export function isRemainingStarter(player: LineupPlayer): boolean {
  return (
    player.slot !== 'INTERCHANGE' &&
    player.slot !== 'BENCH' &&
    Boolean(player.game?.state && REMAINING_STATES.has(player.game.state))
  );
}

function sumActiveSlots(lineupSlots?: ActiveSlotCounts | null): number | null {
  if (!lineupSlots) return null;
  let total = 0;
  let any = false;
  for (const key of ACTIVE_SLOT_KEYS) {
    const count = lineupSlots[key];
    if (typeof count === 'number' && Number.isFinite(count) && count >= 0) {
      total += count;
      any = true;
    }
  }
  return any ? total : null;
}

function shortHandedSuffix({ bye, empty }: Pick<ManGamesSummary, 'bye' | 'empty'>): string | null {
  if (bye > 0 && empty > 0) return `${bye + empty} bye or empty`;
  if (bye > 0) return `${bye} on bye`;
  if (empty > 0) return `${empty} empty`;
  return null;
}

export function summarizeManGames(
  players: readonly LineupPlayer[],
  lineupSlots?: ActiveSlotCounts | null
): ManGamesSummary {
  const starters = players.filter(({ slot }) => slot !== 'INTERCHANGE' && slot !== 'BENCH');
  const expectedStarters = sumActiveSlots(lineupSlots);
  const gamesKnown = starters.some(({ game }) => Boolean(game));
  let played = 0;
  let playing = 0;
  let toPlay = 0;
  let bye = 0;
  for (const { game } of starters) {
    const state = game?.state;
    if (!state) continue;
    if (PLAYED_STATES.has(state)) played += 1;
    else if (state === 'IN_PROGRESS') playing += 1;
    else if (state === 'SCHEDULED') toPlay += 1;
    else if (state === 'BYE') bye += 1;
  }
  const empty = expectedStarters !== null ? Math.max(0, expectedStarters - starters.length) : 0;
  const scheduledStarters = gamesKnown ? played + playing + toPlay : starters.length;
  return {
    startersCount: starters.length,
    expectedStarters,
    gamesKnown,
    scheduledStarters,
    played,
    playing,
    toPlay,
    bye,
    empty,
    shortHanded: bye > 0 || empty > 0,
  };
}

export function formatManGamesLine(
  summary: ManGamesSummary,
  status?: 'SCHEDULED' | 'LIVE' | 'FINAL'
): string | null {
  if (!status || status === 'FINAL') return null;
  const gap = shortHandedSuffix(summary);
  if (status === 'SCHEDULED') {
    if (summary.startersCount === 0) return null;
    if (!summary.gamesKnown && summary.expectedStarters === null) return null;
    const noun = summary.scheduledStarters === 1 ? 'starter' : 'starters';
    const base = `${summary.scheduledStarters} ${noun} scheduled`;
    return gap ? `${base} · ${gap}` : base;
  }
  if (!summary.gamesKnown) return null;
  const base = `${summary.played} played · ${summary.playing} playing · ${summary.toPlay} to play`;
  return gap ? `${base} · ${gap}` : base;
}

/**
 * How many of a team's counting players are on the field or still to come: "2 playing now, 3 still to
 * play". Null when the round's AFL games are not known.
 */
export function playersLeftLine(players: readonly LineupPlayer[]): string | null {
  const games = players.flatMap(({ slot, game }) =>
    slot !== 'INTERCHANGE' && game ? [game.state] : []
  );
  if (games.length === 0) return null;
  const playing = games.filter((state) => state === 'IN_PROGRESS').length;
  const toCome = games.filter((state) => state === 'SCHEDULED').length;
  if (!playing && !toCome) return 'no players left';
  return [playing ? `${playing} playing now` : null, toCome ? `${toCome} still to play` : null]
    .filter(Boolean)
    .join(', ');
}

/** When a live matchup's stats were read, and whether some are a game's in-play numbers. */
export function statsReadLine(time: string, live = false): string {
  return live
    ? `Live stats from ${time}, final numbers after each game`
    : `Latest stats in ${time}`;
}

export interface CategoryMarginInput {
  category: string;
  label: string;
  shortLabel: string;
  homeValue: number | null;
  awayValue: number | null;
  direction: 'HIGH_WINS' | 'LOW_WINS';
  winner: 'home' | 'away' | 'draw';
}

export interface ClosestCategoryEntry {
  category: string;
  label: string;
  shortLabel: string;
  margin: number;
  formattedMargin: string;
  result: 'won' | 'lost' | 'drawn';
}

/** Favourable signed difference from `perspective` (`> 0` ahead, `< 0` behind, `0` level). */
export function categoryMargin(
  row: Pick<CategoryMarginInput, 'homeValue' | 'awayValue' | 'direction'>,
  perspective: 'home' | 'away' = 'home'
): number | null {
  const own = perspective === 'home' ? row.homeValue : row.awayValue;
  const opp = perspective === 'home' ? row.awayValue : row.homeValue;
  if (typeof own !== 'number' || !Number.isFinite(own)) return null;
  if (typeof opp !== 'number' || !Number.isFinite(opp)) return null;
  const diff = row.direction === 'LOW_WINS' ? opp - own : own - opp;
  return Math.abs(diff) < 1e-9 ? 0 : diff;
}

export function formatCategoryMargin(margin: number | null, category: string): string {
  if (typeof margin !== 'number' || !Number.isFinite(margin)) return '–';
  if (Math.abs(margin) < 1e-9) return 'Level';
  const isPct =
    isFantasyCategoryKey(category) && FANTASY_CATEGORIES[category].format === 'percentage';
  const sign = margin > 0 ? '+' : '−';
  const abs = Math.abs(margin);
  const rounded = Math.round(abs * 10) / 10;
  if (rounded === 0) {
    return `${sign}${abs.toFixed(2)}${isPct ? '%' : ''}`;
  }
  const body = isPct
    ? `${rounded.toFixed(1)}%`
    : Number.isInteger(rounded)
      ? String(rounded)
      : rounded.toFixed(1);
  return `${sign}${body}`;
}

export function closestCategories(
  rows: readonly CategoryMarginInput[],
  perspective: 'home' | 'away' = 'home',
  limit = 3
): ClosestCategoryEntry[] {
  return rows
    .flatMap((row, index) => {
      const margin = categoryMargin(row, perspective);
      if (margin === null) return [];
      const denom = Math.max(Math.abs(row.homeValue ?? 0) + Math.abs(row.awayValue ?? 0), 1);
      const result: ClosestCategoryEntry['result'] =
        row.winner === 'draw' ? 'drawn' : row.winner === perspective ? 'won' : 'lost';
      return [
        {
          index,
          relativeGap: Math.abs(margin) / denom,
          entry: {
            category: row.category,
            label: row.label,
            shortLabel: row.shortLabel,
            margin,
            formattedMargin: formatCategoryMargin(margin, row.category),
            result,
          },
        },
      ];
    })
    .sort((a, b) => a.relativeGap - b.relativeGap || a.index - b.index)
    .slice(0, limit)
    .map(({ entry }) => entry);
}

/** An automatic substitution, from the side of one of its two players. */
export interface PlayerAutosub {
  /** He came in, or he went out. */
  came: 'IN' | 'OUT';
  otherPlayerName: string;
}

export function autosubLine({ came, otherPlayerName }: PlayerAutosub): string {
  return came === 'IN'
    ? `Came in for ${otherPlayerName}`
    : `Did not play, ${otherPlayerName} came in`;
}
