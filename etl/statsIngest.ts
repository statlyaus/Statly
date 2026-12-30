import { createHash } from 'crypto';

import { footywireClub } from './fixtureIngest';
import { normalizePlayerRow, type PlayerRow } from './normalizePlayerRow';

/**
 * The trailing sentinel line `fetch_fw_round.R` emits once every stat row has been written. A fetch
 * of named matches also lists the ones Footywire has not posted stats for yet.
 */
export type StatsEndRow = { end_of_stats: number; not_posted?: string[] };

// Footywire's stats tables occasionally spell clubs with nicknames or older names that differ from
// its fixture table (`etl/fixtureIngest.ts`). Normalize known aliases, then fail closed via
// `footywireClub` so unknown club labels never silently turn into 3-letter guesses.
const STATS_CLUB_ALIASES: Record<string, string> = {
  'Adelaide Crows': 'Adelaide',
  Brisbane: 'Brisbane Lions',
  'Carlton Blues': 'Carlton',
  'Collingwood Magpies': 'Collingwood',
  'Essendon Bombers': 'Essendon',
  'Fremantle Dockers': 'Fremantle',
  'Geelong Cats': 'Geelong',
  'Gold Coast Suns': 'Gold Coast',
  'GWS Giants': 'GWS',
  'Greater Western Sydney': 'GWS',
  'Hawthorn Hawks': 'Hawthorn',
  'Melbourne Demons': 'Melbourne',
  'North Melbourne Kangaroos': 'North Melbourne',
  'Port Adelaide Power': 'Port Adelaide',
  'Richmond Tigers': 'Richmond',
  'St Kilda Saints': 'St Kilda',
  'Sydney Swans': 'Sydney',
  'West Coast Eagles': 'West Coast',
};

/**
 * Resolves a Footywire stats club label to its canonical name and abbreviation, throwing on any
 * unknown label instead of guessing a prefix.
 */
export function resolveFootywireClub(team: string): { name: string; abbr: string } {
  const trimmed = String(team ?? '').trim();
  if (!trimmed) {
    throw new Error('Footywire stats row is missing a club name');
  }
  return footywireClub(STATS_CLUB_ALIASES[trimmed] ?? trimmed);
}

/**
 * Validates that `fetch_fw_round.R` finished cleanly (trailing `{"end_of_stats": N}` sentinel
 * matching the row count) and normalizes every player stat row before anything is persisted. No rows
 * at all is an error unless `matchUids`, the named matches with posted stats, is empty.
 */
export function completePlayerStatRows(
  lines: readonly unknown[],
  matchUids?: readonly string[]
): PlayerRow[] {
  const last = lines[lines.length - 1] as Partial<StatsEndRow> | undefined;
  if (!last || typeof last.end_of_stats !== 'number' || !Number.isInteger(last.end_of_stats)) {
    throw new Error('Footywire stats output ended without its end-of-stats line');
  }

  const rawRows = lines.slice(0, -1);
  if (rawRows.length !== last.end_of_stats) {
    throw new Error(
      `Footywire stats output has ${rawRows.length} rows, expected ${last.end_of_stats}`
    );
  }
  if (rawRows.length === 0 && matchUids?.length !== 0) {
    throw new Error('Footywire stats output contained no player rows');
  }

  return rawRows.map((raw) => normalizePlayerRow(raw));
}

/** The requested matches Footywire has posted, from the stats or results fetcher's sentinel line. */
export function postedMatchUids(lines: readonly unknown[], requested: readonly string[]): string[] {
  const notPosted = (lines[lines.length - 1] as Partial<StatsEndRow> | undefined)?.not_posted;
  if (!Array.isArray(notPosted) || notPosted.some((matchUid) => !requested.includes(matchUid))) {
    throw new Error('Footywire output did not say which requested matches are not posted');
  }
  return requested.filter((matchUid) => !notPosted.includes(matchUid));
}

/**
 * Computes a deterministic SHA-256 checksum over a normalized `PlayerRow` with sorted keys so
 * key-order differences never trigger redundant PostgreSQL writes.
 */
export function computeCanonicalRowChecksum(row: PlayerRow): string {
  const sortedEntries = Object.entries(row)
    .filter(([, value]) => value !== undefined)
    .sort(([left], [right]) => left.localeCompare(right));
  return createHash('sha256').update(JSON.stringify(sortedEntries)).digest('hex');
}
