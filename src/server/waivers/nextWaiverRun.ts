/** Waivers run once a day, at 6 am Melbourne time. */
export const WAIVER_RUN_TIME_ZONE = 'Australia/Melbourne';
export const WAIVER_RUN_HOUR = 6;

// The scheduler runs hourly in UTC, so daylight saving is handled here: the daily run is the one that
// lands in the 6 am Melbourne hour.
export function isWaiverRunHour(now: Date): boolean {
  const hour = Number(
    new Intl.DateTimeFormat('en-AU', {
      timeZone: WAIVER_RUN_TIME_ZONE,
      hour: 'numeric',
      hourCycle: 'h23',
    }).format(now)
  );
  return hour === WAIVER_RUN_HOUR;
}

const HOUR_MS = 60 * 60 * 1000;

/**
 * When a claim due at `dueAt` is actually processed: the first daily run (6 am Melbourne, on the
 * hour) at or after it. Melbourne's offset is a whole number of hours, so its hours start on UTC
 * hours; the run is found within 25 hours, across daylight-saving changes.
 */
export function nextWaiverRunAt(dueAt: Date): Date {
  const candidate = new Date(Math.ceil(dueAt.getTime() / HOUR_MS) * HOUR_MS);
  while (!isWaiverRunHour(candidate)) {
    candidate.setTime(candidate.getTime() + HOUR_MS);
  }
  return candidate;
}

/** The latest daily run (6 am Melbourne, on the hour) at or before `now`. */
export function previousWaiverRunAt(now: Date): Date {
  const candidate = new Date(Math.floor(now.getTime() / HOUR_MS) * HOUR_MS);
  while (!isWaiverRunHour(candidate)) {
    candidate.setTime(candidate.getTime() - HOUR_MS);
  }
  return candidate;
}
