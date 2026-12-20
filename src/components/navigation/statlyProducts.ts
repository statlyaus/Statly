import type { StatlyIconName } from '@/components/ui/StatlyIcon';

export const STATLY_PUBLIC_ORIGIN = 'https://statly.com.au';
export const STATLY_FANTASY_ORIGIN = 'https://fantasy.statly.com.au';
export const STATLY_TIPPING_ORIGIN = 'https://tipping.statly.com.au';

export type StatlyProductId = 'home' | 'trades' | 'fantasy' | 'tipping';

export interface StatlyProduct {
  readonly id: StatlyProductId;
  readonly name: string;
  readonly shortName: string;
  readonly description: string;
  readonly href: string;
  readonly localPath: string;
  readonly icon: StatlyIconName;
  /** The product's colour as a ground (style guide, "Product colours"): its bar, masthead and badge. */
  readonly ground: 'ground-cobalt' | 'ground-red' | 'ground-sun';
}

export const STATLY_PRODUCTS: readonly StatlyProduct[] = [
  {
    id: 'trades',
    name: 'AFL Trades',
    shortName: 'Trades',
    description: 'Every AFL trade since 2019, valued by realised outcomes',
    href: `${STATLY_PUBLIC_ORIGIN}/afl`,
    localPath: '/afl',
    icon: 'trade',
    ground: 'ground-cobalt',
  },
  {
    id: 'fantasy',
    name: 'Fantasy',
    shortName: 'Fantasy',
    description: 'Category head-to-head AFL fantasy leagues and live drafts',
    href: STATLY_FANTASY_ORIGIN,
    localPath: '/fantasy',
    icon: 'bolt',
    ground: 'ground-red',
  },
  {
    id: 'tipping',
    name: 'Tipping',
    shortName: 'Tipping',
    description: 'AFL footy tipping with private comps and post-bounce splits',
    href: STATLY_TIPPING_ORIGIN,
    localPath: '/tipping',
    icon: 'footy',
    ground: 'ground-sun',
  },
] as const;

export const STATLY_HOME_PRODUCT: StatlyProduct = {
  id: 'home',
  name: 'Statly home',
  shortName: 'Statly',
  description: 'All Statly AFL products in one place',
  href: STATLY_PUBLIC_ORIGIN,
  localPath: '/',
  icon: 'home',
  ground: 'ground-cobalt',
};

/**
 * Returns the href to another Statly product from the given current space.
 * Stays on relative paths between Statly home and AFL Trades (both on statly.com.au),
 * and uses canonical product origins across subdomains. Pass `currentHref` on signed-out
 * product home pages so selecting the current ("Here") item stays on the landing page
 * instead of redirecting to sign-in.
 */
export function getStatlyProductHref(
  target: StatlyProductId,
  current: StatlyProductId,
  options?: { readonly currentHref?: string }
): string {
  if (target === current && options?.currentHref) {
    return options.currentHref;
  }
  if (target === 'home') {
    return current === 'home' || current === 'trades' ? '/' : STATLY_PUBLIC_ORIGIN;
  }
  if (target === 'trades') {
    return current === 'home' || current === 'trades' ? '/afl' : `${STATLY_PUBLIC_ORIGIN}/afl`;
  }
  if (target === 'fantasy') {
    return current === 'fantasy' ? '/dashboard' : STATLY_FANTASY_ORIGIN;
  }
  return current === 'tipping' ? '/tipping/hub' : STATLY_TIPPING_ORIGIN;
}
