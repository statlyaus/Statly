import type { ReactNode } from 'react';
import StatlyIcon from '@/components/ui/StatlyIcon';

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

/** Signed-out links in the Fantasy header. The other Statly products are in the row above it. */
export const publicNavigationItems: NavigationItem[] = [
  {
    name: 'Dashboard',
    href: '/dashboard',
    description: 'Open your fantasy workspace and leagues',
    icon: <StatlyIcon name="gauge" />,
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
  if (href === '/dashboard') return p === href || p === '/';
  if (href === '/team-analytics' && isAtOrBelow(p, '/rosters')) return true;
  return isAtOrBelow(p, href);
}

function isAtOrBelow(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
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
