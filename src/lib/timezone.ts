import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';

// Common timezones for AFL (Australian focus)
export const COMMON_TIMEZONES = [
  { value: 'Australia/Melbourne', label: 'Melbourne (AEST/AEDT)', offset: '+10/+11' },
  { value: 'Australia/Sydney', label: 'Sydney (AEST/AEDT)', offset: '+10/+11' },
  { value: 'Australia/Brisbane', label: 'Brisbane (AEST)', offset: '+10' },
  { value: 'Australia/Adelaide', label: 'Adelaide (ACST/ACDT)', offset: '+9.5/+10.5' },
  { value: 'Australia/Perth', label: 'Perth (AWST)', offset: '+8' },
  { value: 'Australia/Darwin', label: 'Darwin (ACST)', offset: '+9.5' },
  { value: 'Australia/Hobart', label: 'Hobart (AEST/AEDT)', offset: '+10/+11' },
  { value: 'Pacific/Auckland', label: 'Auckland (NZST/NZDT)', offset: '+12/+13' },
  { value: 'UTC', label: 'UTC (Universal)', offset: '+0' },
  { value: 'America/New_York', label: 'New York (EST/EDT)', offset: '-5/-4' },
  { value: 'America/Los_Angeles', label: 'Los Angeles (PST/PDT)', offset: '-8/-7' },
  { value: 'Europe/London', label: 'London (GMT/BST)', offset: '+0/+1' },
] as const;

/**
 * Convert a local datetime string to UTC for storage
 */
export function localToUtc(localDateTime: string, timeZone: string): Date {
  return fromZonedTime(localDateTime, timeZone);
}

/**
 * Format a date in a specific timezone
 */
export function formatInTimezone(
  date: Date,
  timeZone: string,
  formatString: string = 'PPP p'
): string {
  return formatInTimeZone(date, timeZone, formatString);
}

/**
 * Check if a timezone is valid
 */
export function isValidTimeZone(timeZone: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone });
    return true;
  } catch {
    return false;
  }
}

/**
 * Get user's browser timezone
 */
export function getBrowserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}
