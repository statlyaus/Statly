import type React from 'react';

import type { League, LeagueMember } from '@/types/leagues';

export type TabType =
  | 'overview'
  | 'players'
  | 'teams'
  | 'roster'
  | 'matchups'
  | 'lineup'
  | 'standings'
  | 'trades'
  | 'waivers'
  | 'draft'
  | 'social'
  | 'posts'
  | 'activity'
  | 'team-settings'
  | 'league-settings';

export interface Tab {
  id: TabType;
  name: string;
  icon?: React.ReactNode;
  badge?: number;
  badgeLabel?: string;
  href?: string;
}

export interface TabGroup {
  id: 'play' | 'league' | 'social' | 'settings';
  name: string;
  tabs: Tab[];
}

const LEAGUE_TAB_GROUPS = [
  {
    id: 'play',
    name: 'Play',
    tabIds: ['overview', 'players', 'roster', 'lineup', 'matchups', 'trades', 'waivers', 'draft'],
  },
  { id: 'league', name: 'League', tabIds: ['teams', 'standings'] },
  { id: 'social', name: 'Social', tabIds: ['social', 'posts', 'activity'] },
  { id: 'settings', name: 'Settings', tabIds: ['team-settings', 'league-settings'] },
] as const satisfies ReadonlyArray<{
  id: TabGroup['id'];
  name: string;
  tabIds: readonly TabType[];
}>;

type GroupedLeagueTabId = (typeof LEAGUE_TAB_GROUPS)[number]['tabIds'][number];
const allLeagueTabsAreGrouped: Exclude<TabType, GroupedLeagueTabId> extends never ? true : never =
  true;
void allLeagueTabsAreGrouped;

const TAB_IDS: readonly TabType[] = LEAGUE_TAB_GROUPS.flatMap((group) => group.tabIds);

export const PRIMARY_LEAGUE_TAB_IDS = [
  'overview',
  'lineup',
  'matchups',
  'standings',
  'waivers',
  'trades',
] as const satisfies readonly TabType[];

export const PRE_DRAFT_PRIMARY_LEAGUE_TAB_IDS = [
  'overview',
  'players',
  'draft',
  'teams',
  'lineup',
  'waivers',
] as const satisfies readonly TabType[];

/** The four sections on the phone's bottom bar; every other one is under More. */
export const PHONE_LEAGUE_TAB_IDS = [
  'overview',
  'lineup',
  'matchups',
  'waivers',
] as const satisfies readonly TabType[];

export const PRE_DRAFT_PHONE_LEAGUE_TAB_IDS = [
  'overview',
  'players',
  'draft',
  'teams',
] as const satisfies readonly TabType[];

export interface PartitionedLeagueTabs {
  primaryTabs: Tab[];
  overflowGroups: TabGroup[];
}

/** Before the draft a league leads with the sections that matter then. */
export function isLeaguePreDraft(league: Pick<League, 'draftReadiness' | 'status'>): boolean {
  const readiness = league.draftReadiness;
  return readiness
    ? readiness.status !== 'completed' && !readiness.lifecycle.isComplete
    : league.status === 'preseason';
}

export function partitionLeagueTabs(
  tabGroups: readonly TabGroup[],
  options: { preDraft?: boolean; phone?: boolean } = {}
): PartitionedLeagueTabs {
  const tabsById = new Map<TabType, Tab>();
  for (const group of tabGroups) {
    for (const tab of group.tabs) {
      tabsById.set(tab.id, tab);
    }
  }

  const [preDraftIds, inSeasonIds]: (readonly TabType[])[] = options.phone
    ? [PRE_DRAFT_PHONE_LEAGUE_TAB_IDS, PHONE_LEAGUE_TAB_IDS]
    : [PRE_DRAFT_PRIMARY_LEAGUE_TAB_IDS, PRIMARY_LEAGUE_TAB_IDS];
  const primaryIds = options.preDraft ? preDraftIds : inSeasonIds;
  const primarySet = new Set<TabType>(primaryIds);

  const primaryTabs = primaryIds
    .map((tabId) => tabsById.get(tabId))
    .filter((tab): tab is Tab => Boolean(tab));

  const overflowGroups = tabGroups
    .map((group) => ({
      ...group,
      tabs: group.tabs.filter((tab) => !primarySet.has(tab.id)),
    }))
    .filter((group) => group.tabs.length > 0);

  return { primaryTabs, overflowGroups };
}

export function groupLeagueTabs(tabs: readonly Tab[]): TabGroup[] {
  const tabsById = new Map(tabs.map((tab) => [tab.id, tab]));

  return LEAGUE_TAB_GROUPS.map((group) => ({
    id: group.id,
    name: group.name,
    tabs: group.tabIds
      .map((tabId) => tabsById.get(tabId))
      .filter((tab): tab is Tab => Boolean(tab)),
  })).filter((group) => group.tabs.length > 0);
}

/** League menu items that open the league social page, and the view each opens ('' = chat). */
export const SOCIAL_PAGE_VIEWS = { social: '', posts: 'board', activity: 'activity' } as const;

export function getSocialTabHref(leagueId: string, tabId: keyof typeof SOCIAL_PAGE_VIEWS): string {
  const socialView = SOCIAL_PAGE_VIEWS[tabId];
  return `/leagues/${encodeURIComponent(leagueId)}/social${socialView ? `?view=${socialView}` : ''}`;
}

export interface LeagueSettingsAccess {
  isAdmin: boolean;
  canAccessCompetitionRules: boolean;
}

/** Which league settings the menu offers. Display only: the server checks every read and write. */
export function getLeagueSettingsAccess(
  league: Pick<League, 'ownerId'>,
  currentMember: Pick<LeagueMember, 'role' | 'isCoCommissioner'> | undefined,
  currentUserId: string | undefined
): LeagueSettingsAccess {
  const isLeagueOwner = Boolean(currentUserId) && currentUserId === league.ownerId;
  const isAdmin =
    isLeagueOwner || currentMember?.role === 'owner' || currentMember?.role === 'manager';
  return {
    isAdmin,
    canAccessCompetitionRules: isAdmin || currentMember?.isCoCommissioner === true,
  };
}

/** Every section the viewer's league menu lists. */
export function buildLeagueTabs({
  leagueId,
  socialUnread,
  access: { isAdmin, canAccessCompetitionRules },
  tradeBadgeCount = 0,
}: {
  leagueId: string;
  socialUnread: { chat: number; board: number; activity: number };
  access: LeagueSettingsAccess;
  tradeBadgeCount?: number;
}): Tab[] {
  return [
    { id: 'overview', name: 'Overview' },
    { id: 'players', name: 'Players' },
    { id: 'teams', name: 'Teams' },
    { id: 'lineup', name: 'My Team' },
    { id: 'matchups', name: 'Matchups' },
    { id: 'standings', name: 'Standings' },
    { id: 'trades', name: 'Trades', badge: tradeBadgeCount || undefined, badgeLabel: 'pending' },
    { id: 'waivers', name: 'Waivers' },
    { id: 'draft', name: 'Draft' },
    {
      id: 'social',
      name: 'Chat',
      badge: socialUnread.chat || undefined,
      badgeLabel: 'unread',
      href: getSocialTabHref(leagueId, 'social'),
    },
    {
      id: 'posts',
      name: 'Posts',
      badge: socialUnread.board || undefined,
      badgeLabel: 'unread',
      href: getSocialTabHref(leagueId, 'posts'),
    },
    {
      id: 'activity',
      name: 'Activity',
      badge: socialUnread.activity || undefined,
      badgeLabel: 'unread',
      href: getSocialTabHref(leagueId, 'activity'),
    },
    { id: 'team-settings', name: 'Team settings' },
    ...(canAccessCompetitionRules
      ? [
          {
            id: 'league-settings' as const,
            name: isAdmin ? 'League settings' : 'Competition rules',
          },
        ]
      : []),
  ];
}

function isLeagueTab(value: unknown): value is TabType {
  return typeof value === 'string' && TAB_IDS.includes(value as TabType);
}

export function getLeagueTabFromSearch(
  value: string | null,
  canAccessCompetitionRules = false
): TabType | null {
  // Squad and lineup live on one "My Team" tab; old roster links land there.
  if (value === 'roster') return 'lineup';
  if (value === 'settings' || value === 'league-settings') {
    return canAccessCompetitionRules ? 'league-settings' : 'team-settings';
  }

  return isLeagueTab(value) ? value : null;
}

export function getDraftStatusLabel(status: string | null | undefined): string {
  return `Draft ${(status ?? 'not started').replace(/_/g, ' ')}`;
}
