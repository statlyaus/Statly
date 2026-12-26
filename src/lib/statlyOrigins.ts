/**
 * Single source of truth for Statly's canonical public origins and cross-product URL builders.
 * Pure, framework-agnostic TypeScript so proxy middleware, server routes, metadata, email
 * dispatchers, and client components all read from one place.
 */

export const STATLY_PUBLIC_ORIGIN = 'https://statly.com.au';
export const STATLY_FANTASY_ORIGIN = 'https://fantasy.statly.com.au';
export const STATLY_TIPPING_ORIGIN = 'https://tipping.statly.com.au';

export const STATLY_AFL_TRADES_URL = `${STATLY_PUBLIC_ORIGIN}/afl`;

export function leagueJoinUrl(inviteCode: string): string {
  return `${STATLY_FANTASY_ORIGIN}/leagues/join?code=${encodeURIComponent(inviteCode)}`;
}

export function leagueTabUrl(leagueId: string, tab: 'draft' | 'lineup'): string {
  return `${STATLY_FANTASY_ORIGIN}/leagues/${encodeURIComponent(leagueId)}?tab=${tab}`;
}

export function tippingCompInviteUrl(inviteCode: string): string {
  return `${STATLY_TIPPING_ORIGIN}/tipping/comps?code=${encodeURIComponent(inviteCode)}`;
}
