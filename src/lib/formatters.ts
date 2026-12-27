/**
 * Formats an integer as an English ordinal string (e.g. `1` -> `"1st"`, `12` -> `"12th"`).
 */
export function ordinal(value: number): string {
  const abs = Math.abs(value);
  const mod100 = abs % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${value}th`;
  return `${value}${['th', 'st', 'nd', 'rd'][abs % 10] ?? 'th'}`;
}

/**
 * Rounds a number to 2 decimal places and normalizes `-0` to `0`.
 */
export function roundTwoDecimals(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Formats a Z-score with two decimals and an explicit `+` sign for positive values, or `—` when absent.
 */
export function formatSignedZ(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  const normalized = Object.is(Math.round(value * 100) / 100, -0) ? 0 : value;
  const formatted = normalized.toFixed(2);
  return normalized > 0 ? `+${formatted}` : formatted;
}
