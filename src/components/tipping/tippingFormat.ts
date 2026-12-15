import { formatLeagueTime } from '@/lib/leagueTime';
import type { TippingMissedTipRule } from '@prisma/client';

/** AFL match times are shown in Melbourne time with the zone, as league times are. */
export const TIPPING_TIME_ZONE = 'Australia/Melbourne';

export function formatBounce(iso: string): string {
  return formatLeagueTime(iso, TIPPING_TIME_ZONE, 'full');
}

/** Finals are numbered on from the last home-and-away round (etl/fixtureIngest.ts). */
export function roundLabel(round: number): string {
  return round === 0 ? 'Opening round' : `Round ${round}`;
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
