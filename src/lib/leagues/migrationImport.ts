import {
  LEAGUE_CONSTRAINTS,
  type LeagueScoringMode,
  type MigrationLegacyBadge,
  type MigrationSlotInput,
} from '@/types/leagues';

export const COACH_NAME_MAX_LENGTH = 40;

export interface ParsedMigrationSlot {
  teamName: string;
  placeholderCoach: string | null;
  prevFinishRank: number | null;
  legacyBadge: MigrationLegacyBadge | null;
}

export function cleanMigrationText(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/\p{Cc}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Characters as PostgreSQL's char_length counts them; an emoji is one, not two UTF-16 units. */
function characterCount(value: string): number {
  return Array.from(value).length;
}

/** Shortens to `max` UTF-16 units, the limit of the form fields, without splitting an emoji. */
function truncateText(value: string, max: number): string {
  let result = '';
  for (const character of value) {
    if (result.length + character.length > max) break;
    result += character;
  }
  return result.trim();
}

/** "1 Bayside Ballers" is a ladder only when every line counts up from 1; "18 Greens" is a name. */
function punctuateBareRanks(lines: readonly string[]): readonly string[] {
  const filled = lines.filter((line) => line.trim());
  const isLadder =
    filled.length >= 2 &&
    filled.every((line, index) => new RegExp(`^\\s*#?${index + 1}[^\\S\\t]+\\S`).test(line));
  return isLadder
    ? filled.map((line) => line.replace(/^(\s*#?\d+)[^\S\t]+(?:[.):–—-]\s+)?/, '$1. '))
    : lines;
}

const HEADER_TOKENS = new Set([
  'rank',
  'pos',
  'position',
  '#',
  'team',
  'team name',
  'club',
  'squad',
  'coach',
  'manager',
  'owner',
  'user',
]);

function looksLikeHeaderRow(cells: readonly string[]): boolean {
  const normalized = cells.map((cell) => cell.toLowerCase().trim()).filter(Boolean);
  if (normalized.length === 0) return true;
  const headerMatches = normalized.filter((cell) => HEADER_TOKENS.has(cell)).length;
  return headerMatches >= 2 || (normalized.length === 1 && HEADER_TOKENS.has(normalized[0]));
}

function splitLeadingRank(text: string): { rank: number | null; rest: string } {
  const match = /^#?\s*(\d{1,2})\s*[.):-]\s+(.+)$/.exec(text);
  if (!match) return { rank: null, rest: text };
  const rank = Number.parseInt(match[1]!, 10);
  const inRange = rank >= 1 && rank <= LEAGUE_CONSTRAINTS.maxTeams.max;
  return { rank: inRange ? rank : null, rest: match[2]!.trim() };
}

function parseSingleLine(line: string): {
  rank: number | null;
  teamName: string;
  coachName: string | null;
} | null {
  const trimmed = cleanMigrationText(line);
  if (!trimmed) return null;

  // Tab- or comma-separated spreadsheet rows (e.g. "1\tFitzroy Press\tSam\t64")
  const delimiter = line.includes('\t') ? '\t' : line.split(',').length >= 2 ? ',' : null;
  if (delimiter) {
    const rawCells = line.split(delimiter).map((cell) => cleanMigrationText(cell));
    if (looksLikeHeaderRow(rawCells)) return null;

    let idx = 0;
    let rank: number | null = null;
    if (/^\d{1,2}[.)]?$/.test(rawCells[0] ?? '')) {
      const parsedRank = Number.parseInt(rawCells[0]!, 10);
      if (parsedRank >= 1 && parsedRank <= LEAGUE_CONSTRAINTS.maxTeams.max) {
        rank = parsedRank;
      }
      idx = 1;
    } else {
      // "1. Bayside Ballers, Lachie": the rank shares the first cell with the name.
      const ranked = splitLeadingRank(rawCells[0] ?? '');
      rank = ranked.rank;
      rawCells[0] = ranked.rest;
    }
    const teamName = rawCells[idx] ?? '';
    if (!teamName) return null;

    const nextCell = rawCells[idx + 1] ?? '';
    const coachName = nextCell && !/^\d+(\.\d+)?$/.test(nextCell) ? nextCell : null;
    return { rank, teamName, coachName };
  }

  // Free-form ladder line: optional leading rank ("1.", "1)", "#1 "), team name, optional coach
  const { rank, rest: working } = splitLeadingRank(trimmed);

  if (looksLikeHeaderRow([working])) return null;

  // Trailing parenthetical coach name: "Bontempelli FC (Bazza)"
  const parenMatch = /^(.+?)\s*\(([^()]{1,40})\)\s*$/.exec(working);
  if (parenMatch) {
    return {
      rank,
      teamName: parenMatch[1]!.trim(),
      coachName: parenMatch[2]!.trim() || null,
    };
  }

  // Dash-separated coach name: "Daicos & Chill - Lachie" or "Curnow Medalists — Sarah"
  const dashMatch = /^(.+?)\s+[-–—|]\s+(.+)$/.exec(working);
  if (dashMatch) {
    return {
      rank,
      teamName: dashMatch[1]!.trim(),
      coachName: dashMatch[2]!.trim() || null,
    };
  }

  return { rank, teamName: working, coachName: null };
}

function assignLadderBadges(rows: ParsedMigrationSlot[]): void {
  if (rows.length < 2) return;
  const rankedRows = rows.filter((row) => row.prevFinishRank !== null);
  if (rankedRows.length < 2) return;

  const sortedByRank = [...rankedRows].sort(
    (a, b) => (a.prevFinishRank ?? 999) - (b.prevFinishRank ?? 999)
  );
  const premier = sortedByRank[0];
  const spoon = sortedByRank[sortedByRank.length - 1];
  const firstRow = rows[0];
  const lastRow = rows[rows.length - 1];

  // Assign Premier when #1 is explicitly ranked; assign Wooden Spoon when either every row is
  // ranked or the bottom extracted team carries the highest rank (tolerating a missed middle rank).
  if (premier && premier.prevFinishRank === 1 && firstRow === premier) {
    premier.legacyBadge = 'REIGNING_PREMIER';
  }
  if (spoon && spoon !== premier && (rankedRows.length === rows.length || lastRow === spoon)) {
    spoon.legacyBadge = 'WOODEN_SPOON';
  }
}
export function parseMigrationPaste(rawText: string): ParsedMigrationSlot[] {
  if (typeof rawText !== 'string' || !rawText.trim()) return [];

  const lines = punctuateBareRanks(rawText.split(/\r?\n/));
  const rows: ParsedMigrationSlot[] = [];
  const seenNames = new Set<string>();

  for (const line of lines) {
    if (rows.length >= LEAGUE_CONSTRAINTS.maxTeams.max) break;
    const parsed = parseSingleLine(line);
    if (!parsed) continue;

    const teamName = truncateText(parsed.teamName, LEAGUE_CONSTRAINTS.teamName.maxLength);
    if (characterCount(teamName) < LEAGUE_CONSTRAINTS.teamName.minLength) continue;

    const key = teamName.toLowerCase();
    if (seenNames.has(key)) continue;
    seenNames.add(key);

    const placeholderCoach = parsed.coachName
      ? truncateText(parsed.coachName, COACH_NAME_MAX_LENGTH) || null
      : null;

    rows.push({
      teamName,
      placeholderCoach,
      prevFinishRank: parsed.rank,
      legacyBadge: null,
    });
  }

  // If rows carry sequential or explicit ladder finishes, assign Premier (#1) and Wooden Spoon (last).
  assignLadderBadges(rows);

  return rows;
}

export interface RawExtractedMigrationTeam {
  rank?: number | null;
  teamName?: string | null;
  coachName?: string | null;
}

export interface RawExtractedMigrationPayload {
  leagueName?: string | null;
  teams?: readonly RawExtractedMigrationTeam[] | null;
}

export interface ExtractedMigrationResult {
  leagueName: string | null;
  slots: ParsedMigrationSlot[];
}

/**
 * Sanitizes structured vision / extension extraction output through the exact same length, rank,
 * deduplication, and Premier/Spoon badge invariants as text paste.
 */
export function normalizeExtractedMigrationResult(raw: unknown): ExtractedMigrationResult {
  if (!raw || typeof raw !== 'object') {
    return { leagueName: null, slots: [] };
  }
  const record = raw as RawExtractedMigrationPayload;
  const cleanedLeagueName = truncateText(
    cleanMigrationText(record.leagueName),
    LEAGUE_CONSTRAINTS.name.maxLength
  );
  const leagueName =
    characterCount(cleanedLeagueName) >= LEAGUE_CONSTRAINTS.name.minLength
      ? cleanedLeagueName
      : null;

  const rawTeams = Array.isArray(record.teams) ? record.teams : [];
  const slots: ParsedMigrationSlot[] = [];
  const seenNames = new Set<string>();
  const seenRanks = new Set<number>();

  for (const item of rawTeams) {
    if (slots.length >= LEAGUE_CONSTRAINTS.maxTeams.max) break;
    if (!item || typeof item !== 'object') continue;

    const rawTeamText = cleanMigrationText(item.teamName);
    if (!rawTeamText) continue;
    const stripped = splitLeadingRank(rawTeamText);
    const teamName = truncateText(stripped.rest, LEAGUE_CONSTRAINTS.teamName.maxLength);
    if (characterCount(teamName) < LEAGUE_CONSTRAINTS.teamName.minLength) continue;

    const lowerName = teamName.toLowerCase();
    if (seenNames.has(lowerName)) continue;
    seenNames.add(lowerName);

    const rawCoach = cleanMigrationText(item.coachName);
    const truncatedCoach = rawCoach ? truncateText(rawCoach, COACH_NAME_MAX_LENGTH) : '';
    const placeholderCoach =
      truncatedCoach && truncatedCoach.toLowerCase() !== lowerName ? truncatedCoach : null;

    const candidateRank =
      typeof item.rank === 'number' &&
      Number.isInteger(item.rank) &&
      item.rank >= 1 &&
      item.rank <= LEAGUE_CONSTRAINTS.maxTeams.max
        ? item.rank
        : stripped.rank;
    const prevFinishRank =
      candidateRank !== null && !seenRanks.has(candidateRank) ? candidateRank : null;
    if (prevFinishRank !== null) {
      seenRanks.add(prevFinishRank);
    }

    slots.push({
      teamName,
      placeholderCoach,
      prevFinishRank,
      legacyBadge: null,
    });
  }

  // Sort ranked rows by ascending prevFinishRank so 2-column screenshots scanned row-by-row
  // ([1, 6, 2, 7, ...]) restore ladder order without a non-transitive comparator across null ranks.
  const rankedSorted = slots
    .filter((slot) => slot.prevFinishRank !== null)
    .sort((a, b) => (a.prevFinishRank ?? 0) - (b.prevFinishRank ?? 0));
  if (rankedSorted.length >= 2) {
    let rankedCursor = 0;
    for (let i = 0; i < slots.length; i += 1) {
      if (slots[i]!.prevFinishRank !== null) {
        slots[i] = rankedSorted[rankedCursor]!;
        rankedCursor += 1;
      }
    }
  }

  assignLadderBadges(slots);
  return { leagueName, slots };
}

export type SanitizeMigrationSlotsResult =
  { ok: true; value: ParsedMigrationSlot[] } | { ok: false; error: string };

const VALID_BADGES = new Set<MigrationLegacyBadge>(['REIGNING_PREMIER', 'WOODEN_SPOON']);

/**
 * Server- and client-side boundary validator for migration slots submitted during league creation.
 */
export function sanitizeMigrationSlots(
  slots: readonly MigrationSlotInput[],
  options: { ownerTeamName?: string; maxSlots?: number } = {}
): SanitizeMigrationSlotsResult {
  if (!Array.isArray(slots)) {
    return { ok: false, error: 'Migration teams must be a list' };
  }

  const maxSlots = options.maxSlots ?? LEAGUE_CONSTRAINTS.maxTeams.max - 1;
  if (slots.length > maxSlots) {
    return {
      ok: false,
      error: `You can import at most ${maxSlots} unclaimed teams for this league size`,
    };
  }

  const seenNames = new Set<string>();
  if (options.ownerTeamName) {
    const ownerClean = cleanMigrationText(options.ownerTeamName).toLowerCase();
    if (ownerClean) seenNames.add(ownerClean);
  }

  const normalized: ParsedMigrationSlot[] = [];

  for (const raw of slots) {
    if (!raw || typeof raw !== 'object') {
      return { ok: false, error: 'Invalid migration team entry' };
    }

    const teamName = cleanMigrationText(raw.teamName);
    const { minLength, maxLength } = LEAGUE_CONSTRAINTS.teamName;
    if (characterCount(teamName) < minLength || teamName.length > maxLength) {
      return {
        ok: false,
        error: `Each imported team name must be ${minLength} to ${maxLength} characters`,
      };
    }

    const lower = teamName.toLowerCase();
    if (seenNames.has(lower)) {
      return {
        ok: false,
        error: `Two teams are called "${teamName}". Every team in a league needs its own name.`,
      };
    }
    seenNames.add(lower);

    const coachClean = raw.placeholderCoach ? cleanMigrationText(raw.placeholderCoach) : '';
    if (coachClean.length > COACH_NAME_MAX_LENGTH) {
      return {
        ok: false,
        error: `Coach names must be ${COACH_NAME_MAX_LENGTH} characters or fewer`,
      };
    }

    let prevFinishRank: number | null = null;
    if (raw.prevFinishRank !== null && raw.prevFinishRank !== undefined) {
      if (
        typeof raw.prevFinishRank !== 'number' ||
        !Number.isInteger(raw.prevFinishRank) ||
        raw.prevFinishRank < 1 ||
        raw.prevFinishRank > LEAGUE_CONSTRAINTS.maxTeams.max
      ) {
        return {
          ok: false,
          error: `Previous finish rank must be between 1 and ${LEAGUE_CONSTRAINTS.maxTeams.max}`,
        };
      }
      prevFinishRank = raw.prevFinishRank;
    }

    let legacyBadge: MigrationLegacyBadge | null = null;
    if (raw.legacyBadge !== null && raw.legacyBadge !== undefined) {
      if (!VALID_BADGES.has(raw.legacyBadge)) {
        return { ok: false, error: 'Invalid legacy badge' };
      }
      legacyBadge = raw.legacyBadge;
    }

    normalized.push({
      teamName,
      placeholderCoach: coachClean || null,
      prevFinishRank,
      legacyBadge,
    });
  }

  return { ok: true, value: normalized };
}

export interface GroupChatPitchInput {
  leagueName: string;
  inviteUrl: string;
  inviteCode: string;
  /** The category preset's name; null when the commissioner picked their own. */
  presetName: string | null;
  categoryCount: number;
  scoringMode: LeagueScoringMode;
  unclaimedCount: number;
}

/** The message a commissioner pastes in the group chat. It claims only what this league does. */
export function buildGroupChatPitch(input: GroupChatPitchInput): string {
  const moving = input.unclaimedCount > 0;
  const categories = `${input.categoryCount} categories${input.presetName ? ` (${input.presetName})` : ''}`;
  return [
    `${moving ? `We're moving ${input.leagueName} to Statly` : `Join ${input.leagueName} on Statly`}, where you win stat categories instead of adding up points.`,
    input.scoringMode === 'H2H_MOST_CATEGORIES'
      ? `Win more of the ${categories} than your opponent to win the round.`
      : `Each of the ${categories} you win counts on the ladder.`,
    moving
      ? `${input.unclaimedCount} ${input.unclaimedCount === 1 ? 'team is' : 'teams are'} waiting to be claimed. Pick yours: ${input.inviteUrl}`
      : `See the league and join: ${input.inviteUrl}`,
    `Invite code: ${input.inviteCode}`,
  ].join('\n');
}
