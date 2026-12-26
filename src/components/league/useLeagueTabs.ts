import { useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { League, LeagueMember } from '@/types/leagues';
import { FANTASY_CATEGORIES } from '@/types/fantasyCategories';
import type {
  LeagueTradeCentreSnapshot,
  LeagueTradeDigest,
} from '@/server/leagues/trades/tradeContracts';
import { preloadLeagueTab } from './leagueTabPanels';
import {
  SOCIAL_PAGE_VIEWS,
  getLeagueTabFromSearch,
  getSocialTabHref,
  groupLeagueTabs,
  type Tab,
  type TabType,
} from './leagueTabModel';
import { useLeagueSocialUnread } from './useLeagueSocialUnread';

interface UseLeagueTabsOptions {
  league: League;
  members: LeagueMember[];
  currentUserId?: string;
  initialTradeCentre: LeagueTradeCentreSnapshot | null;
  initialTradeDigest?: LeagueTradeDigest | null;
  initialTab?: string;
}

/**
 * The league page's active tab, kept in step with `?tab=`, plus the viewer's role and the
 * menu built from it.
 */
export function useLeagueTabs({
  league,
  members,
  currentUserId,
  initialTradeCentre,
  initialTradeDigest,
  initialTab,
}: UseLeagueTabsOptions) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const requestedTab = searchParams?.get('tab') ?? null;
  const initialCompetitionRulesAccess =
    currentUserId === league.ownerId ||
    members.some(
      (member) =>
        member.userId === currentUserId &&
        (member.role === 'owner' || member.role === 'manager' || member.isCoCommissioner === true)
    );
  const [activeTab, setActiveTab] = useState<TabType>(
    () =>
      getLeagueTabFromSearch(initialTab ?? requestedTab, initialCompetitionRulesAccess) ??
      'overview'
  );
  const socialUnread = useLeagueSocialUnread(league.id, currentUserId);
  const hasReconciledUrl = useRef(false);

  const currentMember = members.find((member) => member.userId === currentUserId);
  const selectedPlayerId = searchParams?.get('playerId') ?? null;
  const selectedPlayerOwnerMemberId = searchParams?.get('ownerMemberId') ?? null;
  const isLeagueOwner = Boolean(currentUserId) && currentUserId === league.ownerId;
  const isAdmin =
    isLeagueOwner || currentMember?.role === 'owner' || currentMember?.role === 'manager';
  const isCoCommissioner = currentMember?.isCoCommissioner === true;
  const canAccessCompetitionRules = isAdmin || isCoCommissioner;

  useEffect(() => {
    if (!hasReconciledUrl.current && initialTab && requestedTab === null) {
      hasReconciledUrl.current = true;
      return;
    }

    hasReconciledUrl.current = true;
    const urlTab = getLeagueTabFromSearch(requestedTab, canAccessCompetitionRules) ?? 'overview';
    setActiveTab((currentTab) => (currentTab === urlTab ? currentTab : urlTab));
  }, [canAccessCompetitionRules, initialTab, requestedTab]);

  const handleTabChange = (tabId: TabType) => {
    void preloadLeagueTab(tabId);
    // Chat, Posts and Activity live on the league social page, one view each.
    const socialView = SOCIAL_PAGE_VIEWS[tabId as keyof typeof SOCIAL_PAGE_VIEWS];
    if (socialView !== undefined) {
      router.push(getSocialTabHref(league.id, tabId as keyof typeof SOCIAL_PAGE_VIEWS));
      return;
    }
    setActiveTab(tabId);
    const newUrl = `${pathname}?tab=${tabId}`;
    router.push(newUrl, { scroll: false });
  };

  const [tradeBadgeCount, setTradeBadgeCount] = useState<number>(() =>
    initialTradeCentre
      ? initialTradeCentre.counts.inbox + initialTradeCentre.counts.review
      : (initialTradeDigest?.actionRequired ?? 0)
  );

  useEffect(() => {
    setTradeBadgeCount(
      initialTradeCentre
        ? initialTradeCentre.counts.inbox + initialTradeCentre.counts.review
        : (initialTradeDigest?.actionRequired ?? 0)
    );
  }, [initialTradeCentre, initialTradeDigest]);

  useEffect(() => {
    const handleTradesUpdated = (event: Event) => {
      const detail = (event as CustomEvent<{ leagueId?: string; count?: number }>).detail;
      if (detail?.leagueId === league.id && typeof detail.count === 'number') {
        setTradeBadgeCount(detail.count);
      }
    };
    window.addEventListener('statly:trades-updated', handleTradesUpdated);
    return () => window.removeEventListener('statly:trades-updated', handleTradesUpdated);
  }, [league.id]);

  const baseTabs: Tab[] = [
    { id: 'overview', name: 'Overview' },
    { id: 'players', name: 'Players' },
    { id: 'teams', name: 'Teams' },
    { id: 'lineup', name: 'My Team' },
    { id: 'matchups', name: 'Matchups' },
    { id: 'standings', name: 'Standings' },
    {
      id: 'trades',
      name: 'Trades',
      badge: tradeBadgeCount > 0 ? tradeBadgeCount : undefined,
      badgeLabel: 'pending',
    },
    { id: 'waivers', name: 'Waivers' },
    { id: 'draft', name: 'Draft' },
    {
      id: 'social',
      name: 'Chat',
      badge: socialUnread.chat || undefined,
      badgeLabel: 'unread',
      href: getSocialTabHref(league.id, 'social'),
    },
    {
      id: 'posts',
      name: 'Posts',
      badge: socialUnread.board || undefined,
      badgeLabel: 'unread',
      href: getSocialTabHref(league.id, 'posts'),
    },
    {
      id: 'activity',
      name: 'Activity',
      badge: socialUnread.activity || undefined,
      badgeLabel: 'unread',
      href: getSocialTabHref(league.id, 'activity'),
    },
    { id: 'team-settings', name: 'Team settings' },
  ];
  const tabs: Tab[] = canAccessCompetitionRules
    ? [
        ...baseTabs,
        { id: 'league-settings', name: isAdmin ? 'League settings' : 'Competition rules' },
      ]
    : baseTabs;
  const tabGroups = groupLeagueTabs(tabs);

  return {
    activeTab,
    handleTabChange,
    tabGroups,
    currentMember,
    isAdmin,
    canAccessCompetitionRules,
    selectedPlayerId,
    selectedPlayerOwnerMemberId,
  };
}

/** Per-league figures the overview tab shows: active teams, waiver priority, categories. */
export function useLeagueOverviewFacts(
  league: League,
  members: LeagueMember[],
  currentMember: LeagueMember | undefined
) {
  const activeMembers = members.filter((member) => member.isActive !== false);
  const waiverOrder = league.waiverWire?.waiverOrder ?? [];
  const waiverPriorityIndex = currentMember
    ? waiverOrder.findIndex(
        (memberId) => memberId === currentMember.id || memberId === currentMember.userId
      )
    : -1;
  const waiverPriorityLabel =
    waiverPriorityIndex >= 0 ? `Priority ${waiverPriorityIndex + 1}` : 'Not set';
  const waiverPolicyLabel = league.waiverRule ?? 'rolling';
  const categoryLabels = league.categories.map(
    (category) => FANTASY_CATEGORIES[category]?.label ?? category
  );
  const waiverMembersIndex = useMemo(
    () =>
      Object.fromEntries(
        members.map((member) => [
          member.userId,
          {
            userId: member.userId,
            teamId: member.id,
            teamName: member.teamName,
          },
        ])
      ),
    [members]
  );

  return {
    activeMembers,
    waiverPriorityIndex,
    waiverPriorityLabel,
    waiverPolicyLabel,
    categoryLabels,
    waiverMembersIndex,
  };
}
