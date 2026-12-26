/**
 * A move reads round locks and match starts before its transaction, which can then wait many
 * seconds for the League row. These helpers say how long that reading stands, so the move can be
 * refused once it holds the row without reading match timing under the lock.
 */

export const MOVE_TIMING_EXPIRED_MESSAGE =
  'Nobody moved: the round just locked or a match just started. Try again.';

/**
 * When the first of `times` after `now` arrives on this process's clock, or null when none is to
 * come. `nowTakenAt` is what `Date.now()` read when `now` was taken, so an injected `now` works.
 */
export function nextChangeOnClock(
  times: Iterable<Date | null>,
  now: Date,
  nowTakenAt: number
): Date | null {
  let next = Infinity;
  for (const time of times) {
    if (time && time > now) next = Math.min(next, time.getTime());
  }
  return next === Infinity ? null : new Date(nowTakenAt + next - now.getTime());
}

/**
 * Whether a round has locked or a match has started since the timing was read. Ask it after the
 * transaction holds the League row lock; if so, move nobody and let the next try read it again.
 */
export function hasMoveTimingExpired(timing: { validUntil: Date | null }): boolean {
  return Boolean(timing.validUntil && timing.validUntil.getTime() <= Date.now());
}
