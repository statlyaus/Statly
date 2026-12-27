export type WatchlistTagKey = 'TIER_1' | 'TIER_2' | 'TIER_3' | 'SLEEPER' | 'AVOID';

export interface WatchlistTagMeta {
  key: WatchlistTagKey;
  token: string;
  label: string;
  badgeTone: 'brand' | 'neutral' | 'warning';
}

export const WATCHLIST_TAGS: readonly WatchlistTagMeta[] = [
  { key: 'TIER_1', token: 'Tier 1', label: 'Tier 1', badgeTone: 'brand' },
  { key: 'TIER_2', token: 'Tier 2', label: 'Tier 2', badgeTone: 'neutral' },
  { key: 'TIER_3', token: 'Tier 3', label: 'Tier 3', badgeTone: 'neutral' },
  { key: 'SLEEPER', token: 'Sleeper', label: 'Sleeper', badgeTone: 'brand' },
  { key: 'AVOID', token: 'Avoid', label: 'Avoid', badgeTone: 'warning' },
] as const;

export const MAX_WATCHLIST_NOTE_LENGTH = 400;

const TAG_BY_KEY = new Map<WatchlistTagKey, WatchlistTagMeta>(
  WATCHLIST_TAGS.map((meta) => [meta.key, meta])
);
const TAG_BY_TOKEN_LOWER = new Map<string, WatchlistTagKey>(
  WATCHLIST_TAGS.map((meta) => [meta.token.toLowerCase(), meta.key])
);

export interface ParsedWatchlistNote {
  tag: WatchlistTagKey | null;
  text: string;
}

export function getWatchlistTagMeta(tag: WatchlistTagKey): WatchlistTagMeta {
  return TAG_BY_KEY.get(tag) ?? WATCHLIST_TAGS[0]!;
}

/**
 * Parses a stored `DraftWatchlist.notes` string into an optional structured tag prefix (`[Tier 1]`,
 * `[Sleeper]`, `[Avoid]`) and the coach's free-text note. Legacy untagged notes stay intact.
 */
export function parseWatchlistNote(raw: string | null | undefined): ParsedWatchlistNote {
  if (typeof raw !== 'string') return { tag: null, text: '' };
  const trimmed = raw.trim();
  if (!trimmed) return { tag: null, text: '' };

  const match = trimmed.match(/^\[([^\]]+)\]\s*(.*)$/s);
  if (match) {
    const tokenKey = TAG_BY_TOKEN_LOWER.get(match[1]!.trim().toLowerCase());
    if (tokenKey) {
      return {
        tag: tokenKey,
        text: (match[2] ?? '').replace(/\s+/g, ' ').trim(),
      };
    }
  }

  return {
    tag: null,
    text: trimmed.replace(/\s+/g, ' '),
  };
}

export function formatWatchlistNote(
  tag: WatchlistTagKey | null,
  text: string | null | undefined
): string {
  const cleanText = (text ?? '').replace(/\s+/g, ' ').trim();
  const prefix = tag ? `[${getWatchlistTagMeta(tag).token}]` : '';
  const combined = prefix && cleanText ? `${prefix} ${cleanText}` : prefix || cleanText;
  return combined.slice(0, MAX_WATCHLIST_NOTE_LENGTH);
}

export function isAvoidWatchlistNote(raw: string | null | undefined): boolean {
  return parseWatchlistNote(raw).tag === 'AVOID';
}
