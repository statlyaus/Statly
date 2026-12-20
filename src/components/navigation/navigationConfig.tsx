import type { ReactNode } from 'react';
import StatlyIcon from '@/components/ui/StatlyIcon';
import { STATLY_PUBLIC_ORIGIN, STATLY_TIPPING_ORIGIN } from './statlyProducts';

export interface NavigationItem {
  name: string;
  href: string;
  description: string;
  icon: ReactNode;
  submenu?: Array<{
    name: string;
    href: string;
    description: string;
    icon: ReactNode;
  }>;
}

export const publicNavigationItems: NavigationItem[] = [
  {
    name: 'Home',
    href: '/',
    description: 'Product overview and primary entry points',
    icon: <StatlyIcon name="home" />,
  },
  {
    name: 'AFL Trades',
    href: `${STATLY_PUBLIC_ORIGIN}/afl`,
    description: 'Every AFL trade since 2019, valued',
    icon: <StatlyIcon name="trade" />,
  },
  {
    name: 'Fantasy',
    href: '/dashboard',
    description: 'Open your fantasy workspace and leagues',
    icon: <StatlyIcon name="bolt" />,
  },
  {
    name: 'Tipping',
    href: STATLY_TIPPING_ORIGIN,
    description: 'Tip every AFL match and run a comp',
    icon: <StatlyIcon name="footy" />,
  },
  {
    name: 'Players',
    href: '/players',
    description: 'Browse player data and rankings',
    icon: <StatlyIcon name="players" />,
  },
  {
    name: 'Help',
    href: '/help',
    description: 'Documentation and support',
    icon: <StatlyIcon name="help" />,
  },
];

export const primaryNavigationItems: NavigationItem[] = [
  {
    name: 'Dashboard',
    href: '/dashboard',
    description: 'Your product home and recent activity',
    icon: <StatlyIcon name="gauge" />,
  },
  {
    name: 'Players',
    href: '/players',
    description: 'Player pool, rankings, and ownership',
    icon: <StatlyIcon name="players" />,
  },
  {
    name: 'Draft Hub',
    href: '/drafts',
    description: 'Draft rooms, history, and settings',
    icon: <StatlyIcon name="draft" />,
  },
  {
    name: 'Basketball',
    href: '/basketball',
    description: 'Fantasy basketball league tools',
    icon: <StatlyIcon name="basketball" />,
  },
];

export const toolsNavigationItem: NavigationItem = {
  name: 'Tools',
  href: '/live-scoring',
  description: 'Secondary analysis and league utilities',
  icon: <StatlyIcon name="tools" />,
  submenu: [
    {
      name: 'Live Scoring',
      href: '/live-scoring',
      description: 'Focused live matchup scoring',
      icon: <StatlyIcon name="stopwatch" />,
    },
    {
      name: 'AFL Matches',
      href: '/matches',
      description: 'Live matches, top performers, and watched players',
      icon: <StatlyIcon name="footy" />,
    },
    {
      name: 'Waivers & Trades',
      href: '/waivers',
      description: 'Claims, offers, counters, and review workflow',
      icon: <StatlyIcon name="trade" />,
    },
    {
      name: 'Rankings',
      href: '/rankings',
      description: 'Standings, ladders, and projections',
      icon: <StatlyIcon name="ladder" />,
    },
    {
      name: 'Team Analytics',
      href: '/team-analytics',
      description: 'Your roster and team performance',
      icon: <StatlyIcon name="team" />,
    },
    {
      name: 'Commissioner',
      href: '/commissioner',
      description: 'League manager and admin tools',
      icon: <StatlyIcon name="commissioner" />,
    },
    {
      name: 'Help',
      href: '/help',
      description: 'Documentation and support',
      icon: <StatlyIcon name="help" />,
    },
  ],
};

export function isNavActive(pathname: string | null | undefined, href: string): boolean {
  const p = pathname ?? '';
  if (p === href) return true;
  if (href === '/dashboard') return p === '/' || p === '/dashboard';
  if (href === '/leagues') return p.startsWith('/leagues');
  if (href === '/players') return p.startsWith('/players');
  if (href === '/drafts') return p.startsWith('/drafts');
  if (href === '/basketball') return p === '/basketball' || p.startsWith('/basketball/');
  if (href === '/matches') return p.startsWith('/matches');
  if (href === '/live-scoring') return p.startsWith('/live-scoring');
  if (href === '/waivers') return p.startsWith('/waivers');
  if (href === '/rankings') return p.startsWith('/rankings');
  if (href === '/team-analytics')
    return p.startsWith('/team-analytics') || p.startsWith('/rosters');
  if (href === '/commissioner') return p.startsWith('/commissioner');
  if (href === '/help') return p.startsWith('/help');
  return false;
}

export function isDraftHubPath(pathname: string | null | undefined): boolean {
  const p = pathname ?? '';
  return p === '/draft' || p.startsWith('/draft/');
}

export function shouldShowLeagueSwitcher(pathname: string | null | undefined): boolean {
  const p = pathname ?? '';
  return (
    p === '/dashboard' ||
    p === '/' ||
    p.startsWith('/leagues') ||
    p.startsWith('/drafts') ||
    p.startsWith('/players') ||
    p.startsWith('/matches') ||
    p.startsWith('/live-scoring') ||
    p.startsWith('/waivers') ||
    p.startsWith('/team-analytics') ||
    p.startsWith('/rankings') ||
    p.startsWith('/rosters')
  );
}
