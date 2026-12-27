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
  'coach',
  'manager',
  'player',
  'player name',
  'keeper',
  'keepers',
  'name',
  'club',
  'afl club',
  'pos',
  'position',
]);

const POSITION_TOKENS = new Set([
  'DEF',
  'MID',
  'RUC',
  'RUCK',
  'FWD',
  'UTIL',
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

export function resolveCanonicalAflClub(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const cleaned = cleanToken(raw)
    .replace(/^[([{-]+|[)\]}]+$/g, '')
    .trim();
  if (!cleaned) return null;
  const upper = cleaned.toUpperCase();
  if (POSITION_TOKENS.has(upper)) return null;
  if (EXTRA_CLUB_ALIASES[upper]) return EXTRA_CLUB_ALIASES[upper]!;
  if (isKnownTeam(cleaned)) return getTeamName(cleaned);
  return null;
}

function looksLikeHeaderRow(cells: readonly string[]): boolean {
  const normalized = cells.map((cell) => cleanToken(cell).toLowerCase()).filter(Boolean);
  if (normalized.length === 0) return true;
  const hits = normalized.filter((cell) => HEADER_TOKENS.has(cell)).length;
  return hits >= 2 || (normalized.length === 1 && HEADER_TOKENS.has(normalized[0]!));
}

function stripBulletsAndAnnotations(
  rawPlayer: string,
  explicitClubHint?: string | null
): { cleanedName: string; clubHint: string | null } {
  let working = cleanToken(rawPlayer)
    .replace(/^(?:[-*•]+|#?\d{1,2}\s*[.):-])\s*/, '')
    .trim();

  let clubHint = resolveCanonicalAflClub(explicitClubHint);

  // Strip trailing parenthetical / bracketed or dash-separated club / position tags,
  // e.g. "Sam Taylor (GWS) (DEF)" or "Nick Daicos - COLL - MID"
  let changed = true;
  while (changed) {
    changed = false;
    const parenMatch = /^(.+?)\s*[([]([^()[\]]{2,30})[)\]]\s*$/.exec(working);
    if (parenMatch) {
      const inner = parenMatch[2]!.trim();
      const upperInner = inner.toUpperCase().replace(/\s+/g, '');
      const maybeClub = resolveCanonicalAflClub(inner);
      if (POSITION_TOKENS.has(upperInner)) {
        working = parenMatch[1]!.trim();
        changed = true;
        continue;
      }
      if (maybeClub) {
        clubHint = clubHint ?? maybeClub;
        working = parenMatch[1]!.trim();
        changed = true;
        continue;
      }
    }

    const dashSuffix = /^(.+?)\s+[-–—|]\s+([A-Za-z/\s]{2,25})$/.exec(working);
    if (dashSuffix) {
      const rhs = dashSuffix[2]!.trim();
      const upperRhs = rhs.toUpperCase().replace(/\s+/g, '');
      const maybeClub = resolveCanonicalAflClub(rhs);
      if (POSITION_TOKENS.has(upperRhs)) {
        working = dashSuffix[1]!.trim();
        changed = true;
      } else if (maybeClub) {
        clubHint = clubHint ?? maybeClub;
        working = dashSuffix[1]!.trim();
        changed = true;
      }
    }
  }

  return { cleanedName: working, clubHint };
}

interface IndexedPlayer {
  item: KeeperImportPlayerPoolItem;
  canonicalClub: string | null;
  fullKey: string;
  firstInitial: string;
  surnameKey: string;
  lastTokenKey: string;
}

function indexPlayerPool(players: readonly KeeperImportPlayerPoolItem[]): IndexedPlayer[] {
  return players.map((item) => {
    const fullKey = normalizePersonKey(item.name);
    const parts = fullKey.split(' ').filter(Boolean);
    const firstInitial = parts[0]?.[0] ?? '';
    const surnameKey = parts.length > 1 ? parts.slice(1).join(' ') : (parts[0] ?? '');
    const lastTokenKey = parts[parts.length - 1] ?? '';
    return {
      item,
      canonicalClub: resolveCanonicalAflClub(item.club) ?? (item.club.trim() || null),
      fullKey,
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

function resolveIndexedKeeperPlayerEntry(
  rawPlayerText: string,
  indexed: readonly IndexedPlayer[],
  explicitClubHint?: string | null
): Omit<ParsedKeeperPlayerEntry, 'duplicateAcrossTeams'> {
  const rawClean = cleanToken(rawPlayerText);
  const { cleanedName, clubHint } = stripBulletsAndAnnotations(rawClean, explicitClubHint);
  const queryKey = normalizePersonKey(cleanedName);
  if (!queryKey) {
    return { rawText: rawClean, status: 'unmatched', player: null, candidates: [] };
  }

  const clubFiltered = clubHint
    ? indexed.filter((p) => p.canonicalClub?.toLowerCase() === clubHint.toLowerCase())
    : indexed;

  // 1. Exact full-name match
  const exactMatches = clubFiltered.filter((p) => p.fullKey === queryKey);
  if (exactMatches.length > 0) {
    return classifyCandidates(rawClean, exactMatches);
  }

  const tokens = queryKey.split(' ').filter(Boolean);

  // 2. First initial + surname (e.g. "N. Daicos" -> ["n", "daicos"])
  if (tokens.length >= 2 && tokens[0]!.length === 1) {
    const initial = tokens[0]!;
    const rest = tokens.slice(1).join(' ');
    const initialMatches = clubFiltered.filter(
      (p) => p.firstInitial === initial && (p.surnameKey === rest || p.lastTokenKey === rest)
    );
    if (initialMatches.length > 0) {
      return classifyCandidates(rawClean, initialMatches);
    }
  }

  // 3. Surname-only match (e.g. "Bontempelli", "King" + club "STK", or bare "King" -> ambiguous)
  if (tokens.length === 1) {
    const single = tokens[0]!;
    const surnameMatches = clubFiltered.filter(
      (p) => p.surnameKey === single || p.lastTokenKey === single
    );
    if (surnameMatches.length > 0) {
      return classifyCandidates(rawClean, surnameMatches);
    }
  }

  return { rawText: rawClean, status: 'unmatched', player: null, candidates: [] };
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
      const isLabelHeading =
        HEADER_TOKENS.has(heading.toLowerCase()) ||
        POSITION_TOKENS.has(heading.toUpperCase().replace(/\s+/g, ''));
      if (isLabelHeading && activeTeam) {
        if (remainder) {
          for (const token of remainder.split(',')) {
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

    // 4. Comma-separated line: either CSV "Team, Player[, Club][, Pos]", single-team "Player, Club[, Pos]", or comma-listed players
    if (trimmed.includes(',')) {
      const cells = trimmed.split(',').map((cell) => cleanToken(cell));
      if (looksLikeHeaderRow(cells)) continue;
      const matchedFirstCell = matchKnownTeam(cells[0] ?? '');
      if (matchedFirstCell?.kind === 'joined') {
        const playerCell = cells[1] ?? '';
        const thirdCell = cells[2] ?? null;
        const resolvedThirdClub = resolveCanonicalAflClub(thirdCell);
        if (
          cells.length >= 3 &&
          (resolvedThirdClub ||
            POSITION_TOKENS.has((thirdCell ?? '').toUpperCase().replace(/\s+/g, '')))
        ) {
          pushPlayerToken(matchedFirstCell.team, playerCell, resolvedThirdClub);
        } else {
          for (const token of cells.slice(1)) {
            pushPlayerToken(matchedFirstCell.team, token);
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
          trailingCells.every(
            (cell) =>
              resolveCanonicalAflClub(cell) !== null ||
              POSITION_TOKENS.has(cell.toUpperCase().replace(/\s+/g, ''))
          );
        if (isSinglePlayerMetadataRow) {
          const clubHint =
            trailingCells.map((cell) => resolveCanonicalAflClub(cell)).find(Boolean) ?? null;
          pushPlayerToken(activeTeam, cells[0] ?? '', clubHint);
        } else {
          for (const token of cells) {
            pushPlayerToken(activeTeam, token);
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
