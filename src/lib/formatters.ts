/**
 * Formats an integer as an English ordinal string (e.g. `1` -> `"1st"`, `12` -> `"12th"`).
 */
export function ordinal(value: number): string {
  const abs = Math.abs(value);
  const mod100 = abs % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${value}th`;
  return `${value}${['th', 'st', 'nd', 'rd'][abs % 10] ?? 'th'}`;
}
