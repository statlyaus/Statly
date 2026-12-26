/**
 * Pure slow-draft overnight quiet-hours calculations.
 *
 * When a league configures an overnight pause window (e.g. 22:00 to 07:00 in the league's IANA
 * time zone), pick clocks skip quiet hours without consuming active pick time. Because every pick
 * deadline is still stored as a single persisted `pickDeadlineAt` instant, BullMQ expiry jobs,
 * reconcilers, and live countdowns work with zero extra background timers.
 */

export interface OvernightPauseWindow {
  /** Local hour (0–23) when quiet hours begin, inclusive. */
  startHour: number;
  /** Local hour (0–23) when quiet hours end, exclusive. */
  endHour: number;
}

export const DEFAULT_OVERNIGHT_PAUSE_WINDOW: OvernightPauseWindow = {
  startHour: 22,
  endHour: 7,
};

export const OVERNIGHT_HOUR_OPTIONS = Array.from({ length: 24 }, (_, hour) => ({
  value: hour,
  label: formatHourLabel(hour),
}));

export function formatHourLabel(hour: number): string {
  const normalized = ((Math.floor(hour) % 24) + 24) % 24;
  if (normalized === 0) return '12:00 am';
  if (normalized === 12) return '12:00 pm';
  return normalized < 12 ? `${normalized}:00 am` : `${normalized - 12}:00 pm`;
}

export function formatOvernightPauseWindow(window: OvernightPauseWindow | null): string | null {
  if (!window) return null;
  return `${formatHourLabel(window.startHour)} – ${formatHourLabel(window.endHour)}`;
}

export function isValidOvernightHour(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 23;
}

export function normalizeOvernightPauseWindow(
  startHour: unknown,
  endHour: unknown
): OvernightPauseWindow | null {
  if (isValidOvernightHour(startHour) && isValidOvernightHour(endHour) && startHour !== endHour) {
    return { startHour, endHour };
  }
  return null;
}

export type OvernightPauseValidationResult =
  { ok: true; value: OvernightPauseWindow | null } | { ok: false; error: string };

/**
 * Validates optional overnight pause inputs from settings / draft creation payloads.
 * Both values null/undefined disables quiet hours; otherwise both must be whole hours 0–23 and differ.
 */
function parseStrictWholeHour(raw: unknown): number {
  if (typeof raw === 'number') return raw;
  const trimmed = String(raw).trim();
  return /^\d+$/.test(trimmed) ? Number(trimmed) : Number.NaN;
}

export function validateOvernightPauseInput(
  rawStart: unknown,
  rawEnd: unknown
): OvernightPauseValidationResult {
  const startMissing = rawStart === undefined || rawStart === null || rawStart === '';
  const endMissing = rawEnd === undefined || rawEnd === null || rawEnd === '';

  if (startMissing && endMissing) {
    return { ok: true, value: null };
  }
  if (startMissing || endMissing) {
    return {
      ok: false,
      error: 'Set both an overnight pause start hour and resume hour, or leave both empty.',
    };
  }

  const start = parseStrictWholeHour(rawStart);
  const end = parseStrictWholeHour(rawEnd);

  if (!isValidOvernightHour(start) || !isValidOvernightHour(end)) {
    return {
      ok: false,
      error: 'Overnight pause hours must be whole hours between 0 and 23.',
    };
  }

  if (start === end) {
    return {
      ok: false,
      error: 'Overnight pause start and resume hours must be different.',
    };
  }

  return { ok: true, value: { startHour: start, endHour: end } };
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getTimeZonePartsFormatter(timeZone: string): Intl.DateTimeFormat {
  const key = timeZone.trim() || 'UTC';
  const cached = formatterCache.get(key);
  if (cached) return cached;

  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: key,
      hourCycle: 'h23',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      hourCycle: 'h23',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }

  formatterCache.set(key, formatter);
  return formatter;
}

function readLocalClockParts(
  instant: Date,
  timeZone: string
): { hour: number; minute: number; second: number } {
  const parts = getTimeZonePartsFormatter(timeZone).formatToParts(instant);
  let hour = 0;
  let minute = 0;
  let second = 0;
  for (const part of parts) {
    if (part.type === 'hour') {
      const parsed = Number.parseInt(part.value, 10);
      hour = Number.isFinite(parsed) ? parsed % 24 : 0;
    } else if (part.type === 'minute') {
      const parsed = Number.parseInt(part.value, 10);
      minute = Number.isFinite(parsed) ? parsed : 0;
    } else if (part.type === 'second') {
      const parsed = Number.parseInt(part.value, 10);
      second = Number.isFinite(parsed) ? parsed : 0;
    }
  }
  return { hour, minute, second };
}

function isLocalHourQuiet(hour: number, window: OvernightPauseWindow): boolean {
  if (window.startHour > window.endHour) {
    return hour >= window.startHour || hour < window.endHour;
  }
  return hour >= window.startHour && hour < window.endHour;
}

export function isTimeInQuietHours(
  instant: Date,
  timeZone: string,
  window: OvernightPauseWindow | null
): boolean {
  if (!window) return false;
  const { hour } = readLocalClockParts(instant, timeZone);
  return isLocalHourQuiet(hour, window);
}

/**
 * Seconds until the next local clock hour boundary (always in [1, 3600]).
 * Handles half-hour time zones (e.g. Australia/Adelaide) and DST jumps safely.
 */
function secondsUntilNextLocalHour(minute: number, second: number): number {
  const remaining = (59 - minute) * 60 + (60 - second);
  return Math.max(1, Math.min(3_600, remaining));
}

/**
 * Advances from `startedAt` by `activeSeconds` of non-quiet clock time in `timeZone`.
 * Quiet-hour segments do not decrement `activeSeconds`, pushing `pickDeadlineAt` forward.
 */
export function computePickDeadlineWithQuietHours(
  startedAt: Date,
  activeSeconds: number,
  timeZone: string,
  window: OvernightPauseWindow | null
): Date {
  const safeSeconds = Math.max(0, Math.floor(activeSeconds));
  if (!window || safeSeconds === 0) {
    return new Date(startedAt.getTime() + safeSeconds * 1000);
  }

  let cursorMs = startedAt.getTime();
  let remaining = safeSeconds;
  // Cap iterations defensively (even a 24h clock with a 23h quiet window needs <= 600 steps).
  const maxIterations = 1_000;

  for (let step = 0; step < maxIterations && remaining > 0; step += 1) {
    const { hour, minute, second } = readLocalClockParts(new Date(cursorMs), timeZone);
    const toHourBoundary = secondsUntilNextLocalHour(minute, second);

    if (isLocalHourQuiet(hour, window)) {
      cursorMs += toHourBoundary * 1000;
    } else {
      const consume = Math.min(remaining, toHourBoundary);
      cursorMs += consume * 1000;
      remaining -= consume;
    }
  }

  return new Date(cursorMs);
}

/**
 * Counts active (non-quiet) seconds remaining between `now` and `deadlineAt`.
 * Used when pausing a live slow draft so resuming re-applies only the active time that remained.
 */
export function computeActiveRemainingSeconds(
  now: Date,
  deadlineAt: Date,
  timeZone: string,
  window: OvernightPauseWindow | null
): number {
  const wallRemainingSeconds = Math.max(
    0,
    Math.ceil((deadlineAt.getTime() - now.getTime()) / 1000)
  );
  if (!window || wallRemainingSeconds === 0) {
    return wallRemainingSeconds;
  }

  let cursorMs = now.getTime();
  const endMs = deadlineAt.getTime();
  let activeSeconds = 0;
  const maxIterations = 1_000;

  for (let step = 0; step < maxIterations && cursorMs < endMs; step += 1) {
    const { hour, minute, second } = readLocalClockParts(new Date(cursorMs), timeZone);
    const toHourBoundaryMs = secondsUntilNextLocalHour(minute, second) * 1000;
    const sliceMs = Math.min(endMs - cursorMs, toHourBoundaryMs);

    if (!isLocalHourQuiet(hour, window)) {
      activeSeconds += sliceMs / 1000;
    }
    cursorMs += sliceMs;
  }

  return Math.max(0, Math.ceil(activeSeconds));
}
