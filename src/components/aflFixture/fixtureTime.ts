import { useSyncExternalStore } from 'react';

import { TIPPING_TIME_ZONE } from '@/components/tipping/tippingFormat';

const DAY_MS = 24 * 3_600_000;

const noChanges = () => () => {};

function browserZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || TIPPING_TIME_ZONE;
}

/** The visitor's own time zone. Melbourne's on the server and until the page has loaded. */
export function useVisitorZone(): string {
  return useSyncExternalStore(noChanges, browserZone, () => TIPPING_TIME_ZONE);
}

/** "Perth time" for Australia/Perth. */
export function zoneLabel(zone: string): string {
  return `${zone.split('/').at(-1)?.replaceAll('_', ' ') ?? zone} time`;
}

const formats = new Map<string, Intl.DateTimeFormat>();

function formatIn(zone: string, options: Intl.DateTimeFormatOptions, iso: string): string {
  const key = zone + JSON.stringify(options);
  const format =
    formats.get(key) ?? new Intl.DateTimeFormat('en-AU', { ...options, timeZone: zone });
  formats.set(key, format);
  return format.format(new Date(iso)).replaceAll(',', '');
}

/** "7:30 pm", without the zone: the page says once whose time it is. */
export const clockTime = (iso: string, zone: string) =>
  formatIn(zone, { hour: 'numeric', minute: '2-digit', hour12: true }, iso);
/** "Wednesday 17 March". */
export const longDay = (iso: string, zone: string) =>
  formatIn(zone, { weekday: 'long', day: 'numeric', month: 'long' }, iso);
/** "Wed 17 Mar". */
export const shortDay = (iso: string, zone: string) =>
  formatIn(zone, { weekday: 'short', day: 'numeric', month: 'short' }, iso);
/** "Wed 7:30 pm". */
export const weekdayTime = (iso: string, zone: string) =>
  formatIn(zone, { weekday: 'short', hour: 'numeric', minute: '2-digit', hour12: true }, iso);

/** The calendar day in the zone, as "2027-03-17", which sorts and compares. */
export function dayKey(iso: string, zone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(new Date(iso));
}

/** Calendar days from now to the start, so it changes at midnight. */
export function daysUntil(iso: string, nowMs: number, zone: string): number {
  const day = (at: string) => Date.parse(dayKey(at, zone));
  return Math.round((day(iso) - day(new Date(nowMs).toISOString())) / DAY_MS);
}

/** "81 days to go", then "Starts tomorrow", then "Starts in 3h 12m". Null once it has started. */
export function matchCountdown(iso: string, nowMs: number, zone: string): string | null {
  const minutes = Math.ceil((Date.parse(iso) - nowMs) / 60_000);
  if (minutes <= 0) return null;
  const days = daysUntil(iso, nowMs, zone);
  if (days > 1) return `${days} days to go`;
  if (minutes >= 12 * 60) return days === 1 ? 'Starts tomorrow' : 'Starts today';
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `Starts in ${hours}h ${minutes % 60}m` : `Starts in ${minutes}m`;
}
