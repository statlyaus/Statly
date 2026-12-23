import { formatLeagueTime } from '@/lib/leagueTime';
import type { TippingMissedTipRule } from '@prisma/client';

/** AFL match times are shown in Melbourne time with the zone, as league times are. */
export const TIPPING_TIME_ZONE = 'Australia/Melbourne';

export function formatBounce(iso: string): string {
  return formatLeagueTime(iso, TIPPING_TIME_ZONE, 'full');
}

export function formatMatchDayKey(iso: string): string {
  const parts = new Intl.DateTimeFormat('en-AU', {
    timeZone: TIPPING_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(iso));
  const year = parts.find((p) => p.type === 'year')?.value ?? '0000';
  const month = parts.find((p) => p.type === 'month')?.value ?? '00';
  const day = parts.find((p) => p.type === 'day')?.value ?? '00';
  return `${year}-${month}-${day}`;
}

export function formatMatchDayHeading(iso: string): string {
  return new Intl.DateTimeFormat('en-AU', {
    timeZone: TIPPING_TIME_ZONE,
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  }).format(new Date(iso));
}

export function formatMatchTime(iso: string): string {
  return new Intl.DateTimeFormat('en-AU', {
    timeZone: TIPPING_TIME_ZONE,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZoneName: 'short',
  }).format(new Date(iso));
}

/** The parts of a deadline in Melbourne time. AEST or AEDT comes from the date. */
function deadlineParts(iso: string) {
  const parts = new Intl.DateTimeFormat('en-AU', {
    timeZone: TIPPING_TIME_ZONE,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
    timeZoneName: 'short',
  }).formatToParts(new Date(iso));
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '';
  return {
    weekday: get('weekday'),
    date: `${get('day')} ${get('month')}`,
    time: `${get('hour')}:${get('minute')}\u00a0${get('dayPeriod').toLowerCase()}`,
    zone: get('timeZoneName'),
  };
}

/** "5:10 pm AEST on Sunday 19 April", for a sentence. */
export function formatDeadline(iso: string): string {
  const { weekday, date, time, zone } = deadlineParts(iso);
  return `${time} ${zone} on ${weekday} ${date}`;
}

/** "Sun 5:10 pm" over "AEST, 19 April", for a figure in a page head. */
export function formatDeadlineFigure(iso: string): { value: string; note: string } {
  const { weekday, date, time, zone } = deadlineParts(iso);
  return { value: `${weekday.slice(0, 3)} ${time}`, note: `${zone}, ${date}` };
}

/** "Thursday 12 March". */
export function formatLongDay(iso: string): string {
  const { weekday, date } = deadlineParts(iso);
  return `${weekday} ${date}`;
}

export function formatCountdown(iso: string, nowMs: number): string {
  const diffMs = new Date(iso).getTime() - nowMs;
  if (diffMs <= 0) return 'Locked';
  const totalMinutes = Math.floor(diffMs / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  if (days >= 2) return `Locks in ${days}d ${hours}h`;
  if (days === 1) return `Locks in 1d ${hours}h`;
  if (hours >= 1) return `Locks in ${hours}h ${minutes}m`;
  if (minutes >= 1) return `Locks in ${minutes}m`;
  return 'Locks in under 1m';
}

export function isLockImminent(iso: string, nowMs: number): boolean {
  const diffMs = new Date(iso).getTime() - nowMs;
  return diffMs > 0 && diffMs <= 3_600_000;
}

/** Finals are numbered on from the last home-and-away round (etl/fixtureIngest.ts). */
export function roundLabel(round: number): string {
  return round === 0 ? 'Opening round' : `Round ${round}`;
}

export function shortRoundLabel(round: number): string {
  return round === 0 ? 'OR' : `R${round}`;
}

export function formatLadderRecord(entry: {
  readonly wins: number;
  readonly losses: number;
  readonly draws: number;
}): string {
  return entry.draws > 0
    ? `${entry.wins}–${entry.losses}–${entry.draws}`
    : `${entry.wins}–${entry.losses}`;
}

export const MISSED_TIP_LABEL: Record<TippingMissedTipRule, string> = {
  AWAY: 'Away team',
  HOME: 'Home team',
  NONE: 'No tip, no point',
};

export const MISSED_TIP_HINT: Record<TippingMissedTipRule, string> = {
  AWAY: 'A match you forget to tip counts as a tip for the away team.',
  HOME: 'A match you forget to tip counts as a tip for the home team.',
  NONE: 'A match you forget to tip scores nothing.',
};

export function percent(part: number, total: number): number {
  return total === 0 ? 0 : Math.round((part / total) * 100);
}
