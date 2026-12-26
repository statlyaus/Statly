import { formatLeagueTime } from '@/lib/leagueTime';

import type { WaiverClaim, WaiverPlayer, WaiverResult, WaiversSnapshot } from './waiversTypes';

export const isBudgetLeague = (waivers: WaiversSnapshot): boolean =>
  waivers.initialSettings.waiverSettings.system === 'FAAB';

/** "$12". Waiver budgets are whole dollars. */
export const dollars = (amount: number): string => `$${amount.toLocaleString('en-AU')}`;

export const playerName = (index: Record<string, WaiverPlayer>, id: string | undefined): string =>
  (id && index[id]?.name) || 'a player';

/** Your undecided claims in the order the waiver run takes them: higher bid, then your own order. */
export function pendingClaims(waivers: WaiversSnapshot): WaiverClaim[] {
  return waivers.claims
    .filter((claim) => claim.status === 'PENDING')
    .sort(
      (a, b) =>
        (b.bidAmount ?? 0) - (a.bidAmount ?? 0) ||
        a.priority - b.priority ||
        a.createdAt.localeCompare(b.createdAt)
    );
}

/** A new claim goes behind the ones already waiting. */
export function nextPriority(waivers: WaiversSnapshot): number {
  return Math.max(0, ...pendingClaims(waivers).map((claim) => claim.priority)) + 1;
}

export interface Budget {
  balance: number;
  /** Set aside for claims still waiting. */
  held: number;
  left: number;
  minimumBid: number;
}

/** Null in a league with no budget, or when the balance did not load: never guess a balance. */
export function budget(waivers: WaiversSnapshot): Budget | null {
  if (!isBudgetLeague(waivers) || typeof waivers.remainingFAAB !== 'number') return null;
  const held = pendingClaims(waivers).reduce((sum, claim) => sum + (claim.bidAmount ?? 0), 0);
  return {
    balance: waivers.remainingFAAB,
    held,
    left: waivers.remainingFAAB - held,
    // The submit route's own default.
    minimumBid: waivers.initialSettings.waiverSettings.minimumBid ?? 1,
  };
}

/** What is wrong with a typed bid, or null when it can be sent. */
export function bidError(typed: string, { left, held, minimumBid }: Budget): string | null {
  if (!/^\d+$/.test(typed.trim())) return 'Enter your bid in whole dollars.';
  const bid = Number(typed);
  if (bid < minimumBid) return `The lowest bid is ${dollars(minimumBid)}.`;
  if (bid > left) {
    return held > 0
      ? `You can bid up to ${dollars(left)}. Your other claims hold ${dollars(held)}.`
      : `You can bid up to ${dollars(left)}.`;
  }
  return null;
}

export function claimLine(
  claim: WaiverClaim,
  index: Record<string, WaiverPlayer>,
  timeZone: string
): string {
  return [
    typeof claim.bidAmount === 'number' ? `Bid ${dollars(claim.bidAmount)}` : null,
    claim.dropPlayerId ? `Drops ${playerName(index, claim.dropPlayerId)}` : null,
    claim.settlesAt
      ? `Decided ${formatLeagueTime(claim.settlesAt, timeZone)}`
      : 'Held over to a later waiver run',
  ]
    .filter(Boolean)
    .join('. ');
}

/** The next run that decides one of your claims. */
export function nextDecision(waivers: WaiversSnapshot): string | null {
  return (
    pendingClaims(waivers)
      .flatMap((claim) => (claim.settlesAt ? [claim.settlesAt] : []))
      .sort()[0] ?? null
  );
}

export function resultLine(
  result: WaiverResult,
  team: string,
  index: Record<string, WaiverPlayer>
): string {
  const player = playerName(index, result.playerId);
  if (result.type !== 'waiver-successful') return `${team} missed out on ${player}`;
  const bid = typeof result.bidAmount === 'number' ? ` for ${dollars(result.bidAmount)}` : '';
  const drop = result.dropPlayerId ? ` and dropped ${playerName(index, result.dropPlayerId)}` : '';
  return `${team} won ${player}${bid}${drop}`;
}
