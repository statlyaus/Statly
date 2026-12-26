import {
  LEAGUE_CONSTRAINTS,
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
    }
    const teamName = rawCells[idx] ?? '';
    if (!teamName) return null;

    const nextCell = rawCells[idx + 1] ?? '';
    const coachName = nextCell && !/^\d+(\.\d+)?$/.test(nextCell) ? nextCell : null;
    return { rank, teamName, coachName };
  }

  // Free-form ladder line: optional leading rank ("1.", "1)", "#1 "), team name, optional coach
  let working = trimmed;
  let rank: number | null = null;
  const rankMatch = /^(?:#?\s*(\d{1,2})\s*[.):-]\s+)(.+)$/.exec(working);
  if (rankMatch) {
    const parsedRank = Number.parseInt(rankMatch[1]!, 10);
    if (parsedRank >= 1 && parsedRank <= LEAGUE_CONSTRAINTS.maxTeams.max) {
      rank = parsedRank;
    }
    working = rankMatch[2]!.trim();
  }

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

/**
 * Parses a commissioner's pasted ladder, spreadsheet cells, or plain team list into normalized
 * migration rows. Truncates overlong names to field maximums so the review table starts valid, and
 * skips case-insensitive duplicates.
 */
export function parseMigrationPaste(rawText: string): ParsedMigrationSlot[] {
  if (typeof rawText !== 'string' || !rawText.trim()) return [];

  const lines = rawText.split(/\r?\n/);
  const rows: ParsedMigrationSlot[] = [];
  const seenNames = new Set<string>();

  for (const line of lines) {
    if (rows.length >= LEAGUE_CONSTRAINTS.maxTeams.max) break;
    const parsed = parseSingleLine(line);
    if (!parsed) continue;

    const teamName = parsed.teamName.slice(0, LEAGUE_CONSTRAINTS.teamName.maxLength).trim();
    if (teamName.length < LEAGUE_CONSTRAINTS.teamName.minLength) continue;

    const key = teamName.toLowerCase();
    if (seenNames.has(key)) continue;
    seenNames.add(key);

    const placeholderCoach = parsed.coachName
      ? parsed.coachName.slice(0, COACH_NAME_MAX_LENGTH).trim() || null
      : null;

    rows.push({
      teamName,
      placeholderCoach,
      prevFinishRank: parsed.rank,
      legacyBadge: null,
    });
  }

  // If rows carry sequential or explicit ladder finishes, assign Premier (#1) and Wooden Spoon (last).
  if (rows.length >= 2 && rows.every((row) => row.prevFinishRank !== null)) {
    const sortedByRank = [...rows].sort(
      (a, b) => (a.prevFinishRank ?? 999) - (b.prevFinishRank ?? 999)
    );
    const premier = sortedByRank[0];
    const spoon = sortedByRank[sortedByRank.length - 1];
    if (premier && premier.prevFinishRank === 1) {
      premier.legacyBadge = 'REIGNING_PREMIER';
    }
    if (spoon && spoon !== premier) {
      spoon.legacyBadge = 'WOODEN_SPOON';
    }
  }

  return rows;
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
    if (teamName.length < minLength || teamName.length > maxLength) {
      return {
        ok: false,
        error: `Each imported team name must be ${minLength}-${maxLength} characters`,
      };
    }

    const lower = teamName.toLowerCase();
    if (seenNames.has(lower)) {
      return {
        ok: false,
        error: `Duplicate team name "${teamName}" — every team in a league needs a unique name`,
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
  inviteCode?: string;
  presetName: string;
  unclaimedCount: number;
}

export function buildGroupChatPitch(input: GroupChatPitchInput): string {
  const codeMatch = /[?&]code=([A-Z0-9]+)/i.exec(input.inviteUrl);
  const code = input.inviteCode ?? codeMatch?.[1] ?? '';
  const spotsLine =
    input.unclaimedCount > 0
      ? `I've already loaded our teams (${input.unclaimedCount} ${input.unclaimedCount === 1 ? 'team' : 'teams'} ready to claim) — tap your team name to lock in your spot:`
      : 'Tap the link to preview the categories and claim your spot:';

  return [
    `Moved ${input.leagueName} over to Statly Fantasy for 9-category AFL head-to-head (${input.presetName} — win 5+ stat categories each week, every line matters).`,
    spotsLine,
    input.inviteUrl,
    code ? `Invite code: ${code}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}
