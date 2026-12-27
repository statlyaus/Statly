export const MIN_PICK_SECONDS = 15;
export const MAX_PICK_SECONDS = 86_400;
/** Pick clocks of 30 minutes or longer run as asynchronous slow drafts. */
export const SLOW_DRAFT_MIN_PICK_SECONDS = 1_800;

export const TIME_PER_PICK_OPTIONS = [
  { value: 15, label: '15 seconds' },
  { value: 30, label: '30 seconds' },
  { value: 60, label: '1 minute' },
  { value: 90, label: '1.5 minutes' },
  { value: 120, label: '2 minutes' },
  { value: 180, label: '3 minutes' },
  { value: 300, label: '5 minutes' },
  { value: 600, label: '10 minutes' },
  { value: 1_800, label: '30 minutes (slow draft)' },
  { value: 3_600, label: '1 hour (slow draft)' },
  { value: 7_200, label: '2 hours (slow draft)' },
  { value: 14_400, label: '4 hours (slow draft)' },
  { value: 28_800, label: '8 hours (slow draft)' },
  { value: 43_200, label: '12 hours (slow draft)' },
  { value: 86_400, label: '24 hours (slow draft)' },
] as const;

export function isSlowDraftPickSeconds(seconds: number): boolean {
  return Number.isFinite(seconds) && seconds >= SLOW_DRAFT_MIN_PICK_SECONDS;
}

export function formatPickDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '2 minutes';
  if (seconds >= 3_600) {
    const totalMins = Math.round(seconds / 60);
    const hours = Math.floor(totalMins / 60);
    const mins = totalMins % 60;
    if (mins === 0) {
      return `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
    }
    return `${hours}h ${mins}m`;
  }
  if (seconds === 90) return '1.5 minutes';
  if (seconds % 60 === 0) {
    const minutes = seconds / 60;
    return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
  }
  return `${seconds} ${seconds === 1 ? 'second' : 'seconds'}`;
}

export function formatPickClock(seconds: number): string {
  const duration = formatPickDuration(seconds);
  return isSlowDraftPickSeconds(seconds)
    ? `${duration} per pick (slow draft)`
    : `${duration} per pick`;
}

export const POSITION_LIMIT_KEYS = ['DEF', 'MID', 'RUC', 'FWD', 'BENCH'] as const;

export type PositionLimitKey = (typeof POSITION_LIMIT_KEYS)[number];

export type DraftPickOrderMode = 'random' | 'manual';

export type DraftPositionLimits = Record<PositionLimitKey, number>;

/** The most players a team can carry in one line (30), or on the bench (20). */
export function maxPositionLimit(key: PositionLimitKey): number {
  return key === 'BENCH' ? 20 : 30;
}

export const DEFAULT_DRAFT_POSITION_LIMITS: DraftPositionLimits = {
  DEF: 5,
  MID: 7,
  RUC: 2,
  FWD: 4,
  BENCH: 4,
};

export const LOCAL_TEST_DRAFT_POSITION_LIMITS: DraftPositionLimits = {
  DEF: 1,
  MID: 15,
  RUC: 1,
  FWD: 1,
  BENCH: 4,
};

export function isValidPickSeconds(value: number): boolean {
  return Number.isInteger(value) && value >= MIN_PICK_SECONDS && value <= MAX_PICK_SECONDS;
}

export function normalizePickSeconds(value: unknown): number | undefined {
  const parsed = typeof value === 'number' ? value : Number.parseInt(String(value), 10);
  return Number.isFinite(parsed) && isValidPickSeconds(parsed) ? parsed : undefined;
}

export function normalizeDraftPickOrderMode(value: unknown): DraftPickOrderMode {
  return String(value ?? '')
    .trim()
    .toLowerCase() === 'manual'
    ? 'manual'
    : 'random';
}

export function normalizeDraftPositionLimits(value: unknown): DraftPositionLimits {
  if (typeof value === 'string' && value.trim()) {
    try {
      return normalizeDraftPositionLimits(JSON.parse(value));
    } catch {
      return { ...DEFAULT_DRAFT_POSITION_LIMITS };
    }
  }

  if (!value || typeof value !== 'object') {
    return { ...DEFAULT_DRAFT_POSITION_LIMITS };
  }

  return POSITION_LIMIT_KEYS.reduce<DraftPositionLimits>((limits, key) => {
    const source = value as Partial<Record<PositionLimitKey, unknown>>;
    const parsed =
      typeof source[key] === 'number' ? source[key] : Number.parseInt(String(source[key]), 10);
    limits[key] =
      Number.isFinite(parsed) && parsed >= 0
        ? Math.min(Math.floor(parsed), maxPositionLimit(key))
        : DEFAULT_DRAFT_POSITION_LIMITS[key];
    return limits;
  }, {} as DraftPositionLimits);
}

export function getRosterSizeFromPositionLimits(limits: DraftPositionLimits): number {
  return limits.DEF + limits.MID + limits.RUC + limits.FWD;
}

export function getBenchSizeFromPositionLimits(limits: DraftPositionLimits): number {
  return limits.BENCH;
}
