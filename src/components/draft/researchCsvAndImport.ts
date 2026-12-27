import { formatByeRoundsBadge, formatInjurySummary } from '@/lib/players/positionalVorp';
import { getWatchlistTagMeta, parseWatchlistNote } from '@/lib/players/watchlistNotes';
import type { DraftPlayer } from '@/types/draft';
import { FANTASY_CATEGORIES, type FantasyCategoryKey } from '@/types/fantasyCategories';

import type { ProjectedResearchPlayer, StatDisplayBasis } from './playerResearchModel';

const FORMULA_TRIGGER = /^[=+\-@\t\r]/;

function csvEscapeCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/** Protects free-text spreadsheet cells against formula execution while keeping numeric cells numeric. */
function csvTextCell(raw: string | null | undefined): string {
  const value = (raw ?? '').replace(/[\r\n]+/g, ' ').trim();
  if (!value) return '';
  const safe = FORMULA_TRIGGER.test(value) ? `'${value}` : value;
  return csvEscapeCell(safe);
}

function csvNumberCell(value: number | null | undefined, decimals?: number): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '';
  if (decimals === undefined) return String(value);
  const rounded = Object.is(Number(value.toFixed(decimals)), -0) ? 0 : value;
  return rounded.toFixed(decimals);
}

export function buildResearchCsv(input: {
  players: readonly ProjectedResearchPlayer[];
  categories: readonly FantasyCategoryKey[];
  statBasis: StatDisplayBasis;
  notesByPlayerId?: ReadonlyMap<string, string>;
}): string {
  const validCategories = input.categories.filter((category) =>
    Boolean(FANTASY_CATEGORIES[category])
  );

  const headers = [
    'Player',
    'Club',
    'Position',
    'Previous Position',
    'Bye',
    'ADP',
    '% Owned',
    'Injury',
    'GP',
    'TOG%',
    'Statly Z',
    'VORP',
    'Tier',
    'Notes',
    ...validCategories.map((category) => FANTASY_CATEGORIES[category].label),
  ];

  const rows = input.players.map((player) => {
    const parsedNote = parseWatchlistNote(input.notesByPlayerId?.get(player.id));
    const tierLabel = parsedNote.tag ? getWatchlistTagMeta(parsedNote.tag).label : '';
    const statSource =
      input.statBasis === 'totals' ? (player.seasonTotals ?? player.stats) : player.stats;

    const statCells = validCategories.map((category) => {
      const val = statSource?.[category];
      if (typeof val !== 'number' || !Number.isFinite(val)) return '';
      const meta = FANTASY_CATEGORIES[category];
      if (meta.format === 'percentage') return val.toFixed(1);
      if (input.statBasis === 'totals') {
        return Number.isInteger(val) ? String(val) : val.toFixed(1);
      }
      return val.toFixed(meta.format === 'decimal' ? 2 : 1);
    });

    return [
      csvTextCell(player.name),
      csvTextCell(player.club),
      csvTextCell(player.position),
      csvTextCell(player.previousPosition ?? ''),
      csvTextCell(formatByeRoundsBadge(player.byeRounds) ?? ''),
      csvNumberCell(player.adp, 1),
      csvNumberCell(player.rosteredPct),
      csvTextCell(formatInjurySummary(player) ?? ''),
      csvNumberCell(player.gamesPlayed),
      csvNumberCell(player.timeOnGroundPct, 1),
      csvNumberCell(player.statlyZScore, 2),
      csvNumberCell(player.vorpScore, 2),
      csvTextCell(tierLabel),
      csvTextCell(parsedNote.text),
      ...statCells,
    ].join(',');
  });

  return [headers.map(csvEscapeCell).join(','), ...rows].join('\n');
}

export interface BulkRankingParseResult {
  matched: DraftPlayer[];
  duplicates: string[];
  ambiguous: string[];
  unmatched: string[];
}

function normalizeLookupName(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanPastedEntry(rawLine: string): string {
  let cleaned = rawLine.trim();
  // Strip spreadsheet tab/comma extra columns after the player name if rank is column 1
  if (cleaned.includes('\t')) {
    const parts = cleaned
      .split('\t')
      .map((part) => part.trim())
      .filter(Boolean);
    cleaned = /^\d+[.)]?$/.test(parts[0] ?? '') ? (parts[1] ?? '') : (parts[0] ?? '');
  }
  // Strip leading rank prefixes like "1.", "2)", "#3", "12 - "
  cleaned = cleaned.replace(/^#?\d+\s*[.):-]?\s+/, '');
  // Strip trailing club/position annotations like "(COL)", "(DEF/MID)", or " - Collingwood"
  cleaned = cleaned.replace(/\s*\([^)]*\)\s*$/, '');
  cleaned = cleaned.replace(/\s+[-–—]\s+.*$/, '');
  return cleaned.trim();
}

/**
 * Matches a newline- or comma-separated pasted ranking list against `availablePlayers`.
 * Prefers exact normalized name matches and never guesses an ambiguous surname.
 */
export function parseBulkRankingNames(
  rawText: string,
  availablePlayers: readonly DraftPlayer[]
): BulkRankingParseResult {
  const entries = rawText
    .split(/[\r\n,]+/)
    .map(cleanPastedEntry)
    .filter((entry) => entry.length > 0);

  const exactIndex = new Map<string, DraftPlayer[]>();
  const normalizedPool = availablePlayers.map((player) => {
    const normalized = normalizeLookupName(player.name);
    const list = exactIndex.get(normalized) ?? [];
    list.push(player);
    exactIndex.set(normalized, list);
    return { player, normalized };
  });

  const seenIds = new Set<string>();
  const matched: DraftPlayer[] = [];
  const duplicates: string[] = [];
  const ambiguous: string[] = [];
  const unmatched: string[] = [];

  for (const rawEntry of entries) {
    const needle = normalizeLookupName(rawEntry);
    if (!needle) continue;

    const exactHits = exactIndex.get(needle) ?? [];
    let resolved: DraftPlayer | null = null;

    if (exactHits.length === 1) {
      resolved = exactHits[0]!;
    } else if (exactHits.length > 1) {
      ambiguous.push(rawEntry);
      continue;
    } else {
      const partialHits = normalizedPool.filter((entry) => {
        const tokens = entry.normalized.split(' ');
        return (
          entry.normalized.startsWith(`${needle} `) ||
          tokens.includes(needle) ||
          (needle.includes(' ') && entry.normalized.includes(needle))
        );
      });
      if (partialHits.length === 1) {
        resolved = partialHits[0]!.player;
      } else if (partialHits.length > 1) {
        ambiguous.push(rawEntry);
        continue;
      } else {
        unmatched.push(rawEntry);
        continue;
      }
    }

    if (seenIds.has(resolved.id)) {
      duplicates.push(rawEntry);
      continue;
    }
    seenIds.add(resolved.id);
    matched.push(resolved);
  }

  return { matched, duplicates, ambiguous, unmatched };
}
