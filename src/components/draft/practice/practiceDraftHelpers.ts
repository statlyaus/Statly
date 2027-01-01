import type {
  PracticeBotSpeed,
  PracticeCategoryKey,
  PracticeDraftFormat,
  PracticeDraftPick,
  PracticeDraftState,
  PracticeDraftTeam,
} from '@/lib/draft/practiceDraftEngine';

export interface SavedMockDraftEntry {
  id: string;
  savedAt: string;
  teamCount: number;
  format: PracticeDraftFormat;
  rounds: number;
  grade: string;
  rank: number;
  totalZ: number;
  topPicks: string[];
  punts: string[];
}

export interface SavedPracticeDraft {
  draftState: PracticeDraftState;
  queueIds: string[];
  puntedCategories: PracticeCategoryKey[];
  /** Whether My Sheet was ordering the list and the auto-picks. */
  useCheatSheetOrder: boolean;
}

export interface PickTrainSlot {
  pickNumber: number;
  round: number;
  pickInRound: number;
  team: PracticeDraftTeam | undefined;
  pick: PracticeDraftPick | null;
  status: 'done' | 'current' | 'upcoming';
}

export type PositionFilter = 'ALL' | 'DEF' | 'MID' | 'RUC' | 'FWD';
export type RailTab = 'SQUAD' | 'QUEUE' | 'SHEET' | 'LOG' | 'TEAMS';
export type SortKey = 'rank' | 'games' | 'disposals' | 'hitouts' | PracticeCategoryKey;

const HISTORY_STORAGE_KEY = 'statly_practice_draft_history_v1';
const CHEAT_SHEET_STORAGE_KEY = 'statly_practice_cheat_sheet_v1';
const ACTIVE_DRAFT_STORAGE_KEY = 'statly_practice_draft_active_v1';
const FINISHED_DRAFT_STORAGE_KEY = 'statly_practice_draft_finished_v1';

export const TEAM_COUNT_OPTIONS = [4, 6, 8, 10, 12] as const;

export const TIMER_OPTIONS = [
  { value: 0, label: 'Untimed' },
  { value: 30, label: '30s' },
  { value: 60, label: '60s' },
  { value: 90, label: '90s' },
] as const;

export const BOT_SPEED_DELAY_MS: Record<PracticeBotSpeed, number> = {
  INSTANT: 60,
  FAST: 320,
  REALISTIC: 950,
};

export const POSITION_FILTERS: readonly PositionFilter[] = ['ALL', 'DEF', 'MID', 'RUC', 'FWD'];

export function formatOverall(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return value >= 0 ? `+${value.toFixed(1)}` : value.toFixed(1);
}

export function formatStat(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return value.toFixed(1);
}

export function zBadgeClass(z: number | null | undefined, punted = false): string {
  if (punted) return 'line-through text-muted-foreground';
  if (z === null || z === undefined || !Number.isFinite(z)) return 'text-muted-foreground';
  if (z >= 1.5) return 'rounded bg-success-soft px-1.5 py-0.5 font-semibold text-success';
  if (z >= 0.5) return 'font-medium text-foreground';
  return 'text-muted-foreground';
}

export function playClockChime(frequency = 660, durationSec = 0.14): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationSec);
    window.setTimeout(() => void ctx.close(), 250);
  } catch {
    // Ignore autoplay restrictions or environments without Web Audio.
  }
}

export function makeFreshSeed(): number {
  return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
}

export function loadSavedHistory(): SavedMockDraftEntry[] {
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as SavedMockDraftEntry[]).slice(0, 5) : [];
  } catch {
    return [];
  }
}

export function saveHistoryEntries(entries: SavedMockDraftEntry[]): void {
  try {
    window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors.
  }
}

export function loadSavedCheatSheet(): string[] {
  try {
    const raw = window.localStorage.getItem(CHEAT_SHEET_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function saveCheatSheetIds(ids: string[]): void {
  try {
    window.localStorage.setItem(CHEAT_SHEET_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage quota errors.
  }
}

function loadSavedDraft(storageKey: string): SavedPracticeDraft | null {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedPracticeDraft> | null;
    if (
      !parsed?.draftState?.config?.positionLimits ||
      typeof parsed.draftState.currentPickNumber !== 'number' ||
      typeof parsed.draftState.totalPicks !== 'number' ||
      !Array.isArray(parsed.draftState.teams) ||
      !Array.isArray(parsed.draftState.picks)
    ) {
      return null;
    }
    return {
      draftState: parsed.draftState,
      queueIds: Array.isArray(parsed.queueIds)
        ? parsed.queueIds.filter((id): id is string => typeof id === 'string')
        : [],
      puntedCategories: Array.isArray(parsed.puntedCategories) ? parsed.puntedCategories : [],
      useCheatSheetOrder: parsed.useCheatSheetOrder === true,
    };
  } catch {
    return null;
  }
}

function saveDraft(storageKey: string, draft: SavedPracticeDraft): void {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(draft));
  } catch {
    // Ignore storage quota errors.
  }
}

export function loadSavedActiveDraft(): SavedPracticeDraft | null {
  const saved = loadSavedDraft(ACTIVE_DRAFT_STORAGE_KEY);
  return saved?.draftState.completed ? null : saved;
}

export function saveActiveDraftSnapshot(snapshot: SavedPracticeDraft): void {
  saveDraft(ACTIVE_DRAFT_STORAGE_KEY, snapshot);
}

/** The last finished draft, whole, so its report can be opened again. */
export function loadSavedFinishedDraft(): SavedPracticeDraft | null {
  const saved = loadSavedDraft(FINISHED_DRAFT_STORAGE_KEY);
  return saved?.draftState.completed ? saved : null;
}

export function saveFinishedDraft(finished: SavedPracticeDraft): void {
  saveDraft(FINISHED_DRAFT_STORAGE_KEY, finished);
}

export function clearSavedActiveDraft(): void {
  try {
    window.localStorage.removeItem(ACTIVE_DRAFT_STORAGE_KEY);
  } catch {
    // Ignore storage errors.
  }
}

export function formatByeRounds(byeRounds?: number[]): string {
  if (!byeRounds || byeRounds.length === 0) return '—';
  const midSeason = byeRounds.filter((r) => r >= 11 && r <= 16);
  const shown = midSeason.length > 0 ? midSeason : byeRounds;
  return shown.map((r) => `R${r}`).join('/');
}

/** Swaps an id with its nearest listed neighbour; ids the list leaves out keep their place. */
export function moveListedId(
  ids: string[],
  listed: readonly { id: string }[],
  id: string,
  direction: -1 | 1
): string[] {
  const from = listed.findIndex((entry) => entry.id === id);
  const neighbour = from < 0 ? undefined : listed[from + direction]?.id;
  if (!neighbour) return ids;
  return ids.map((entry) => (entry === id ? neighbour : entry === neighbour ? id : entry));
}
