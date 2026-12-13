import type React from 'react';

export type TabType =
  | 'overview'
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
    tabIds: ['overview', 'roster', 'lineup', 'matchups', 'trades', 'waivers', 'draft'],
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

export function getTabOptionLabel(tab: Tab): string {
  if (!tab.badge) return tab.name;
  return `${tab.name} (${tab.badge} ${tab.badgeLabel ?? 'unread'})`;
}

/** League menu items that open the league social page, and the view each opens ('' = chat). */
export const SOCIAL_PAGE_VIEWS = { social: '', posts: 'board', activity: 'activity' } as const;

export function getSocialTabHref(leagueId: string, tabId: keyof typeof SOCIAL_PAGE_VIEWS): string {
  const socialView = SOCIAL_PAGE_VIEWS[tabId];
  return `/leagues/${encodeURIComponent(leagueId)}/social${socialView ? `?view=${socialView}` : ''}`;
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
