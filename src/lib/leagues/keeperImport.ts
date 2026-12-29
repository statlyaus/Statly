// cspell:words FREO lachie lachlan ollie ruckmen
import { getTeamName, isKnownTeam } from '@/lib/teamLogos';
import { FANTASY_CATEGORIES, type FantasyCategoryKey } from '@/types/fantasyCategories';

export interface KeeperImportPlayerPoolItem {
  id: string;
  name: string;
  club: string;
  position: string;
  active: boolean;
  categoryZScores?: Partial<Record<FantasyCategoryKey, number>>;
}

export interface KeeperImportTeamTarget {
  memberId: string;
  teamName: string;
}

export type ParsedKeeperPlayerStatus = 'matched' | 'ambiguous' | 'inactive' | 'unmatched';

export interface ParsedKeeperPlayerEntry {
  rawText: string;
  status: ParsedKeeperPlayerStatus;
  player: KeeperImportPlayerPoolItem | null;
  candidates: KeeperImportPlayerPoolItem[];
  duplicateAcrossTeams: boolean;
}

export interface ParsedTeamKeeperImport {
  memberId: string;
  teamName: string;
  entries: ParsedKeeperPlayerEntry[];
}

export interface KeeperRosterPasteResult {
  teams: ParsedTeamKeeperImport[];
  unclaimedTeamsMatched: string[];
  unmatchedTeamNames: string[];
}

export interface ParseKeeperRosterOptions {
  defaultMemberId?: string;
  unclaimedSlotNames?: readonly string[];
}

export interface TeamCategoryFitItem {
  key: FantasyCategoryKey;
  shortLabel: string;
  averageZ: number;
}

export interface TeamCategoryFitSummary {
  strongest: TeamCategoryFitItem[];
  weakest: TeamCategoryFitItem[];
}

const HEADER_TOKENS = new Set([
  'team',
  'team name',
  'fantasy team',
  'squad',
  'roster',
  'coach',
  'manager',
  'player',
  'players',
  'player name',
  'keeper',
  'keepers',
  'name',
  'club',
  'afl club',
  'pos',
  'position',
  'backs',
  'defender',
  'defenders',
  'defence',
  'defense',
  'mid',
  'mids',
  'midfield',
  'midfielder',
  'midfielders',
  'ruck',
  'rucks',
  'ruckmen',
  'forward',
  'forwards',
  'bench',
  'interchange',
  'int',
  'emergency',
  'emergencies',
  'emg',
  'flex',
  'utility',
  'reserves',
  'starters',
]);

const POSITION_TOKENS = new Set([
  'DEF',
  'MID',
  'RUC',
  'RUCK',
  'FWD',
  'UTIL',
  'FLEX',
  'BENCH',
  'INT',
  'EMG',
  'DEF/MID',
  'MID/DEF',
  'MID/FWD',
  'FWD/MID',
  'DEF/FWD',
  'FWD/DEF',
  'RUC/FWD',
  'FWD/RUC',
  'DEF/RUC',
  'RUC/DEF',
]);

const SLOT_CODE_RE =
  /^(?:D|DEF|B|M|MID|R|RUC|RUCK|F|FWD|U|UTIL|FLEX|BENCH|BN|INT|IC|E|EMG)\d{1,2}$/i;

const GIVEN_NAME_ALIAS_GROUPS: ReadonlyArray<readonly string[]> = [
  ['lachie', 'lachlan'],
  ['matt', 'matthew'],
  ['mitch', 'mitchell'],
  ['tom', 'tommy', 'thomas'],
  ['ollie', 'oliver'],
  ['cam', 'cameron'],
  ['josh', 'joshua'],
  ['zac', 'zach', 'zachary'],
  ['nic', 'nick', 'nicholas'],
  ['dan', 'danny', 'daniel'],
  ['sam', 'samuel'],
  ['ben', 'benjamin'],
  ['will', 'william'],
  ['alex', 'alexander'],
  ['charlie', 'charles'],
  ['ed', 'eddie', 'edward'],
  ['harry', 'harrison'],
  ['pat', 'paddy', 'patrick'],
  ['tim', 'timothy'],
  ['chris', 'christopher'],
  ['brad', 'bradley'],
];

const GIVEN_NAME_ALIASES: ReadonlyMap<string, ReadonlySet<string>> = (() => {
  const map = new Map<string, ReadonlySet<string>>();
  for (const group of GIVEN_NAME_ALIAS_GROUPS) {
    const set = new Set(group);
    for (const alias of group) {
      map.set(alias, set);
    }
  }
  return map;
})();

const EXTRA_CLUB_ALIASES: Record<string, string> = {
  COLL: 'Collingwood',
  FREO: 'Fremantle',
  DOGS: 'Western Bulldogs',
  ROOS: 'North Melbourne',
};

function cleanToken(value: string): string {
  return value
    .replace(/\p{Cc}/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeTeamLookupKey(value: string): string {
  return cleanToken(value)
    .replace(/['’`]/g, "'")
    .toLowerCase()
    .replace(/^#?\d{1,2}\s*[.):-]\s+/, '');
}

function normalizePersonKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`-]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isPositionOrSlotToken(raw: string): boolean {
  const upper = cleanToken(raw).toUpperCase().replace(/\s+/g, '');
  return Boolean(upper) && (POSITION_TOKENS.has(upper) || SLOT_CODE_RE.test(upper));
}

function isHeaderOrLineLabel(raw: string): boolean {
  const cleaned = cleanToken(raw);
  if (!cleaned) return false;
  return HEADER_TOKENS.has(cleaned.toLowerCase()) || isPositionOrSlotToken(cleaned);
}

export function resolveCanonicalAflClub(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = cleanToken(raw)
    .replace(/^[([{-]+|[)\]}]+$/g, '')
    .trim();
  if (!cleaned) return null;
  const upper = cleaned.toUpperCase();
  if (isPositionOrSlotToken(upper)) return null;
  if (EXTRA_CLUB_ALIASES[upper]) return EXTRA_CLUB_ALIASES[upper]!;
  if (isKnownTeam(cleaned)) return getTeamName(cleaned);
  return null;
}

function looksLikeHeaderRow(cells: readonly string[]): boolean {
  const normalized = cells.map((cell) => cleanToken(cell)).filter(Boolean);
  if (normalized.length === 0) return true;
  if (normalized.length === 1) return isHeaderOrLineLabel(normalized[0]!);
  const hits = normalized.filter((cell) => HEADER_TOKENS.has(cell.toLowerCase())).length;
  return hits >= 2;
}

function parseClubOrPositionAnnotation(raw: string): { club: string | null } | null {
  const cleaned = cleanToken(raw);
  if (!cleaned) return null;
  if (isPositionOrSlotToken(cleaned)) return { club: null };
  const singleClub = resolveCanonicalAflClub(cleaned);
  if (singleClub) return { club: singleClub };

  const delimited = cleaned
    .split(/(?:[,;|]|\s+[-–—/]\s+)/)
    .map((part) => cleanToken(part))
    .filter(Boolean);
  if (delimited.length >= 2) {
    let club: string | null = null;
    for (const part of delimited) {
      if (isPositionOrSlotToken(part)) continue;
      const partClub = resolveCanonicalAflClub(part);
      if (!partClub) return null;
      club = club ?? partClub;
    }
    return { club };
  }

  const words = cleaned.split(/\s+/);
  if (words.length >= 2) {
    const tailPos = words[words.length - 1]!;
    if (isPositionOrSlotToken(tailPos)) {
      const leadClub = resolveCanonicalAflClub(words.slice(0, -1).join(' '));
      if (leadClub) return { club: leadClub };
    }
    const headPos = words[0]!;
    if (isPositionOrSlotToken(headPos)) {
      const trailClub = resolveCanonicalAflClub(words.slice(1).join(' '));
      if (trailClub) return { club: trailClub };
    }
  }

  return null;
}

function stripBulletsAndAnnotations(
  rawPlayer: string,
  explicitClubHint?: string | null
): { cleanedName: string; clubHint: string | null } {
  let working = cleanToken(rawPlayer)
    .replace(/^(?:[-*•]+|#?\d{1,2}\s*[.):-])\s*/, '')
    .replace(
      /^(?:(?:D|DEF|B|M|MID|R|RUC|RUCK|F|FWD|U|UTIL|FLEX|BENCH|BN|INT|IC|E|EMG)\d{1,2}(?:[.):-]|\s+)|\[[A-Za-z/]+\]\s+)\s*/i,
      ''
    )
    .trim();

  let clubHint = resolveCanonicalAflClub(explicitClubHint);

  // Strip trailing parenthetical / bracketed or dash-separated club / position tags,
  // e.g. "Sam Taylor (GWS) (DEF)", "Nick Daicos (COL - DEF/MID)", or "Nick Daicos - COLL - MID"
  let changed = true;
  while (changed) {
    changed = false;
    const parenMatch = /^(.+?)\s*[([]([^()[\]]{2,45})[)\]]\s*$/.exec(working);
    if (parenMatch) {
      const parsed = parseClubOrPositionAnnotation(parenMatch[2]!);
      if (parsed) {
        clubHint = clubHint ?? parsed.club;
        working = parenMatch[1]!.trim();
        changed = true;
        continue;
      }
    }

    const dashSuffix = /^(.+?)\s+[-–—|]\s+([A-Za-z/,\s-]{2,40})$/.exec(working);
    if (dashSuffix) {
      const parsed = parseClubOrPositionAnnotation(dashSuffix[2]!);
      if (parsed) {
        clubHint = clubHint ?? parsed.club;
        working = dashSuffix[1]!.trim();
        changed = true;
      }
    }
  }

  const lastFirstMatch = /^([^,]+),\s*([^,]+)$/.exec(working);
  if (lastFirstMatch) {
    working = `${lastFirstMatch[2]!.trim()} ${lastFirstMatch[1]!.trim()}`.trim();
  }

  return { cleanedName: working, clubHint };
}

interface IndexedPlayer {
  item: KeeperImportPlayerPoolItem;
  canonicalClub: string | null;
  fullKey: string;
  firstTokenKey: string;
  firstInitial: string;
  surnameKey: string;
  lastTokenKey: string;
}

function indexPlayerPool(players: readonly KeeperImportPlayerPoolItem[]): IndexedPlayer[] {
  return players.map((item) => {
    const fullKey = normalizePersonKey(item.name);
    const parts = fullKey.split(' ').filter(Boolean);
    const firstTokenKey = parts[0] ?? '';
    const firstInitial = firstTokenKey[0] ?? '';
    const surnameKey = parts.length > 1 ? parts.slice(1).join(' ') : firstTokenKey;
    const lastTokenKey = parts[parts.length - 1] ?? '';
    return {
      item,
      canonicalClub: resolveCanonicalAflClub(item.club) ?? (item.club.trim() || null),
      fullKey,
      firstTokenKey,
      firstInitial,
      surnameKey,
      lastTokenKey,
    };
  });
}

function classifyCandidates(
  rawText: string,
  matches: readonly IndexedPlayer[]
): Omit<ParsedKeeperPlayerEntry, 'duplicateAcrossTeams'> {
  const active = matches.filter((m) => m.item.active).map((m) => m.item);
  if (active.length === 1) {
    return { rawText, status: 'matched', player: active[0]!, candidates: [] };
  }
  if (active.length > 1) {
    return { rawText, status: 'ambiguous', player: null, candidates: active };
  }
  const inactive = matches.filter((m) => !m.item.active).map((m) => m.item);
  if (inactive.length > 0) {
    return { rawText, status: 'inactive', player: inactive[0]!, candidates: [] };
  }
  return { rawText, status: 'unmatched', player: null, candidates: [] };
}

export function resolveKeeperPlayerEntry(
  rawPlayerText: string,
  players: readonly KeeperImportPlayerPoolItem[],
  explicitClubHint?: string | null
): Omit<ParsedKeeperPlayerEntry, 'duplicateAcrossTeams'> {
  return resolveIndexedKeeperPlayerEntry(rawPlayerText, indexPlayerPool(players), explicitClubHint);
}

interface PlayerNameMatches {
  players: IndexedPlayer[];
  /** False when only a surname or first initial matched, which another player could share. */
  isFullName: boolean;
}

function findPlayersByName(
  queryKey: string,
  pool: readonly IndexedPlayer[]
): PlayerNameMatches | null {
  // 1. Exact full-name match
  const exactMatches = pool.filter((p) => p.fullKey === queryKey);
  if (exactMatches.length > 0) return { players: exactMatches, isFullName: true };

  const [given = '', ...restTokens] = queryKey.split(' ');
  const rest = restTokens.join(' ');
  const surnamePool = rest
    ? pool.filter((p) => p.surnameKey === rest || p.lastTokenKey === rest)
    : [];

  // 2. Surname alone (e.g. "Bontempelli", "De Goey", or bare "King" -> ambiguous), or first initial
  // + surname (e.g. "N. Daicos" -> ["n", "daicos"]). Read together, because one text can be both:
  // "O'Brien" is keyed as "o brien", and "J. Williams" is also the end of "Bailey J. Williams".
  const shortMatches = pool.filter(
    (p) =>
      p.surnameKey === queryKey ||
      p.lastTokenKey === queryKey ||
      (given.length === 1 && p.firstInitial === given && surnamePool.includes(p))
  );
  if (shortMatches.length > 0) return { players: shortMatches, isFullName: false };

  // 3. Shortened AFL given-name alias + surname (e.g. "Lachie Neale" <-> "Lachlan Neale")
  const aliases = GIVEN_NAME_ALIASES.get(given);
  const aliasMatches = aliases ? surnamePool.filter((p) => aliases.has(p.firstTokenKey)) : [];
  return aliasMatches.length > 0 ? { players: aliasMatches, isFullName: true } : null;
}

function resolveIndexedKeeperPlayerEntry(
  rawPlayerText: string,
  indexed: readonly IndexedPlayer[],
  explicitClubHint?: string | null
): Omit<ParsedKeeperPlayerEntry, 'duplicateAcrossTeams'> {
  const rawClean = cleanToken(rawPlayerText);
  const { cleanedName, clubHint } = stripBulletsAndAnnotations(rawClean, explicitClubHint);
  const queryKey = normalizePersonKey(cleanedName);
  if (!queryKey) return classifyCandidates(rawClean, []);

  const clubPool = clubHint
    ? indexed.filter((p) => p.canonicalClub?.toLowerCase() === clubHint.toLowerCase())
    : indexed;
  const clubMatches = findPlayersByName(queryKey, clubPool);
  if (clubMatches || !clubHint) return classifyCandidates(rawClean, clubMatches?.players ?? []);

  // The pasted club can be last season's, so look for the player at any club. A full name is enough
  // to match; a surname or initial could be someone else, so the commissioner chooses.
  const anyClubMatches = findPlayersByName(queryKey, indexed);
  // The pasted club may still have him under a middle name: "Bailey Williams" at West Coast is
  // Bailey J. Williams, not the Bailey Williams at another club.
  const nameParts = queryKey.split(' ');
  const clubNamesakes = clubPool.filter(
    (p) => p.firstTokenKey === nameParts[0] && p.lastTokenKey === nameParts.at(-1)
  );
  if (!anyClubMatches || (anyClubMatches.isFullName && clubNamesakes.length === 0)) {
    return classifyCandidates(rawClean, anyClubMatches?.players ?? []);
  }
  const candidates = [...clubNamesakes, ...anyClubMatches.players]
    .filter((p) => p.item.active)
    .map((p) => p.item);
  return {
    rawText: rawClean,
    status: candidates.length > 0 ? 'ambiguous' : 'unmatched',
    player: null,
    candidates,
  };
}

export function recomputeKeeperImportDuplicates(
  teams: readonly ParsedTeamKeeperImport[]
): ParsedTeamKeeperImport[] {
  const dedupedWithinTeams = teams.map((team) => {
    const seenWithinTeam = new Set<string>();
    const entries: ParsedKeeperPlayerEntry[] = [];
    for (const entry of team.entries) {
      if (entry.status === 'matched' && entry.player) {
        if (seenWithinTeam.has(entry.player.id)) continue;
        seenWithinTeam.add(entry.player.id);
      }
      entries.push(entry);
    }
    return { ...team, entries };
  });

  const teamCountByPlayerId = new Map<string, number>();
  for (const team of dedupedWithinTeams) {
    for (const entry of team.entries) {
      if (entry.status === 'matched' && entry.player) {
        teamCountByPlayerId.set(
          entry.player.id,
          (teamCountByPlayerId.get(entry.player.id) ?? 0) + 1
        );
      }
    }
  }

  return dedupedWithinTeams.map((team) => ({
    ...team,
    entries: team.entries.map((entry) => ({
      ...entry,
      duplicateAcrossTeams:
        entry.status === 'matched' && entry.player
          ? (teamCountByPlayerId.get(entry.player.id) ?? 0) > 1
          : false,
    })),
  }));
}

function splitCsvCells(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]!;
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(cleanToken(current));
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(cleanToken(current));
  return cells;
}

export function parseKeeperRosterPaste(
  rawText: string,
  teams: readonly KeeperImportTeamTarget[],
  players: readonly KeeperImportPlayerPoolItem[],
  options: ParseKeeperRosterOptions = {}
): KeeperRosterPasteResult {
  const baseTeams: ParsedTeamKeeperImport[] = teams.map((team) => ({
    memberId: team.memberId,
    teamName: team.teamName,
    entries: [],
  }));

  if (typeof rawText !== 'string' || !rawText.trim()) {
    return { teams: baseTeams, unclaimedTeamsMatched: [], unmatchedTeamNames: [] };
  }

  const teamByKey = new Map<string, ParsedTeamKeeperImport>();
  for (const team of baseTeams) {
    teamByKey.set(normalizeTeamLookupKey(team.teamName), team);
  }

  const unclaimedByKey = new Map<string, string>();
  for (const slotName of options.unclaimedSlotNames ?? []) {
    const cleaned = cleanToken(slotName);
    if (cleaned) unclaimedByKey.set(normalizeTeamLookupKey(cleaned), cleaned);
  }

  const matchKnownTeam = (
    candidate: string
  ):
    | { kind: 'joined'; team: ParsedTeamKeeperImport }
    | { kind: 'unclaimed'; slotName: string }
    | null => {
    const key = normalizeTeamLookupKey(candidate);
    if (!key) return null;
    const exactJoined = teamByKey.get(key);
    if (exactJoined) return { kind: 'joined', team: exactJoined };
    const exactUnclaimed = unclaimedByKey.get(key);
    if (exactUnclaimed) return { kind: 'unclaimed', slotName: exactUnclaimed };
    return null;
  };

  const unclaimedMatchedSet = new Set<string>();
  const unmatchedTeamsSet = new Set<string>();

  const defaultTeam = options.defaultMemberId
    ? (baseTeams.find((team) => team.memberId === options.defaultMemberId) ?? null)
    : null;
  let activeTeam: ParsedTeamKeeperImport | null = defaultTeam;
  let activeTeamIsUnclaimed = false;

  const indexedPlayers = indexPlayerPool(players);

  const pushPlayerToken = (
    team: ParsedTeamKeeperImport | null,
    playerToken: string,
    clubHint?: string | null
  ) => {
    const cleaned = cleanToken(playerToken);
    if (!cleaned || !team) return;
    if (looksLikeHeaderRow([cleaned])) return;
    const resolved = resolveIndexedKeeperPlayerEntry(cleaned, indexedPlayers, clubHint);
    team.entries.push({ ...resolved, duplicateAcrossTeams: false });
  };

  for (const rawLine of rawText.split(/\r?\n/)) {
    const trimmed = cleanToken(rawLine);
    if (!trimmed) continue;

    // 1. Tab-separated spreadsheet row: Team \t Player [\t Club] [\t Position]
    //    or single-team row: [Rank \t] Player [\t Club] [\t Position]
    if (rawLine.includes('\t')) {
      const cells = rawLine.split('\t').map((cell) => cleanToken(cell));
      if (looksLikeHeaderRow(cells)) continue;
      const teamCell = cells[0] ?? '';
      const playerCell = cells[1] ?? '';
      const clubCell = cells[2] ?? null;
      const matchedTeam = matchKnownTeam(teamCell);
      if (matchedTeam?.kind === 'joined') {
        pushPlayerToken(matchedTeam.team, playerCell, clubCell);
      } else if (matchedTeam?.kind === 'unclaimed') {
        unclaimedMatchedSet.add(matchedTeam.slotName);
      } else if (activeTeam) {
        if (/^#?\d{1,2}[.)]?$/.test(teamCell) && playerCell) {
          pushPlayerToken(activeTeam, playerCell, clubCell);
        } else {
          pushPlayerToken(activeTeam, teamCell, playerCell || null);
        }
      } else if (!activeTeamIsUnclaimed && teamCell) {
        unmatchedTeamsSet.add(teamCell);
      }
      continue;
    }

    // 2. Team heading with colon: "Daicos & Chill:" or "Daicos & Chill: Sam Taylor, King"
    const colonMatch = /^([^:]{2,50}):\s*(.*)$/.exec(trimmed);
    if (colonMatch) {
      const heading = colonMatch[1]!.trim();
      const remainder = colonMatch[2]!.trim();
      const matchedTeam = matchKnownTeam(heading);
      if (matchedTeam?.kind === 'joined') {
        activeTeam = matchedTeam.team;
        activeTeamIsUnclaimed = false;
        if (remainder) {
          for (const token of remainder.split(',')) {
            pushPlayerToken(activeTeam, token);
          }
        }
        continue;
      }
      if (matchedTeam?.kind === 'unclaimed') {
        unclaimedMatchedSet.add(matchedTeam.slotName);
        activeTeam = null;
        activeTeamIsUnclaimed = true;
        continue;
      }
      const isLabelHeading = isHeaderOrLineLabel(heading);
      if (isLabelHeading) {
        if (activeTeam && remainder) {
          for (const token of splitCsvCells(remainder)) {
            pushPlayerToken(activeTeam, token);
          }
        }
        continue;
      }
      if (!defaultTeam) {
        unmatchedTeamsSet.add(heading);
        activeTeam = null;
        activeTeamIsUnclaimed = true;
        continue;
      }
    }

    // 3. Bare team heading on its own line (no commas)
    if (!trimmed.includes(',')) {
      const bareHeading = matchKnownTeam(trimmed);
      if (bareHeading?.kind === 'joined') {
        activeTeam = bareHeading.team;
        activeTeamIsUnclaimed = false;
        continue;
      }
      if (bareHeading?.kind === 'unclaimed') {
        unclaimedMatchedSet.add(bareHeading.slotName);
        activeTeam = null;
        activeTeamIsUnclaimed = true;
        continue;
      }
    }

    // 4. Comma-separated line: either CSV "Team, Player[, Club][, Pos]", single-team "Player, Club[, Pos]",
    //    unquoted "Last, First[, Club][, Pos]", or comma-listed players
    if (trimmed.includes(',')) {
      const cells = splitCsvCells(trimmed);
      if (looksLikeHeaderRow(cells)) continue;
      const isClubOrPosCell = (cell: string) =>
        resolveCanonicalAflClub(cell) !== null || isPositionOrSlotToken(cell);
      const tryResolveLastFirst = (surnameCell: string, givenCell: string, restCells: string[]) => {
        if (!surnameCell || !givenCell || !restCells.every(isClubOrPosCell)) return null;
        const clubHint = restCells.map((c) => resolveCanonicalAflClub(c)).find(Boolean) ?? null;
        const resolved = resolveIndexedKeeperPlayerEntry(
          `${surnameCell}, ${givenCell}`,
          indexedPlayers,
          clubHint
        );
        return resolved.status !== 'unmatched' ? resolved : null;
      };

      const matchedFirstCell = matchKnownTeam(cells[0] ?? '');
      if (matchedFirstCell?.kind === 'joined') {
        const playerCell = cells[1] ?? '';
        const thirdCell = cells[2] ?? null;
        const resolvedThirdClub = resolveCanonicalAflClub(thirdCell);
        if (cells.length >= 3 && (resolvedThirdClub || isPositionOrSlotToken(thirdCell ?? ''))) {
          pushPlayerToken(matchedFirstCell.team, playerCell, resolvedThirdClub);
        } else {
          const lastFirst =
            cells.length >= 3
              ? tryResolveLastFirst(cells[1] ?? '', cells[2] ?? '', cells.slice(3).filter(Boolean))
              : null;
          if (lastFirst) {
            matchedFirstCell.team.entries.push({ ...lastFirst, duplicateAcrossTeams: false });
          } else {
            for (const token of cells.slice(1)) {
              pushPlayerToken(matchedFirstCell.team, token);
            }
          }
        }
        continue;
      }
      if (matchedFirstCell?.kind === 'unclaimed') {
        unclaimedMatchedSet.add(matchedFirstCell.slotName);
        continue;
      }
      if (activeTeam) {
        const trailingCells = cells.slice(1).filter(Boolean);
        const isSinglePlayerMetadataRow =
          cells.length >= 2 &&
          cells.length <= 3 &&
          trailingCells.length > 0 &&
          trailingCells.every(isClubOrPosCell);
        if (isSinglePlayerMetadataRow) {
          const clubHint =
            trailingCells.map((cell) => resolveCanonicalAflClub(cell)).find(Boolean) ?? null;
          pushPlayerToken(activeTeam, cells[0] ?? '', clubHint);
        } else {
          const lastFirst = tryResolveLastFirst(
            cells[0] ?? '',
            cells[1] ?? '',
            cells.slice(2).filter(Boolean)
          );
          if (lastFirst) {
            activeTeam.entries.push({ ...lastFirst, duplicateAcrossTeams: false });
          } else {
            for (const token of cells) {
              pushPlayerToken(activeTeam, token);
            }
          }
        }
        continue;
      }
      if (activeTeamIsUnclaimed) {
        continue;
      }
      if (cells[0]) {
        unmatchedTeamsSet.add(cells[0]);
      }
      continue;
    }

    // 5. Plain player line under activeTeam / defaultMemberId
    if (activeTeam) {
      pushPlayerToken(activeTeam, trimmed);
    } else if (!activeTeamIsUnclaimed && !looksLikeHeaderRow([trimmed])) {
      unmatchedTeamsSet.add(trimmed);
    }
  }

  return {
    teams: recomputeKeeperImportDuplicates(baseTeams),
    unclaimedTeamsMatched: Array.from(unclaimedMatchedSet),
    unmatchedTeamNames: Array.from(unmatchedTeamsSet),
  };
}

const FIT_STRENGTH_THRESHOLD = 0.2;

export function summarizeTeamCategoryFit(
  players: ReadonlyArray<Pick<KeeperImportPlayerPoolItem, 'categoryZScores'>>,
  categories: readonly FantasyCategoryKey[]
): TeamCategoryFitSummary {
  if (players.length === 0 || categories.length === 0) {
    return { strongest: [], weakest: [] };
  }

  const averages: TeamCategoryFitItem[] = [];

  for (const key of categories) {
    let sum = 0;
    let count = 0;
    for (const player of players) {
      const z = player.categoryZScores?.[key];
      if (typeof z === 'number' && Number.isFinite(z)) {
        sum += z;
        count += 1;
      }
    }
    if (count > 0) {
      averages.push({
        key,
        shortLabel: FANTASY_CATEGORIES[key]?.shortLabel ?? key,
        averageZ: Number((sum / count).toFixed(2)),
      });
    }
  }

  const strongest = averages
    .filter((item) => item.averageZ >= FIT_STRENGTH_THRESHOLD)
    .sort((a, b) => b.averageZ - a.averageZ)
    .slice(0, 2);

  const weakest = averages
    .filter((item) => item.averageZ <= -FIT_STRENGTH_THRESHOLD)
    .sort((a, b) => a.averageZ - b.averageZ)
    .slice(0, 2);

  return { strongest, weakest };
}
