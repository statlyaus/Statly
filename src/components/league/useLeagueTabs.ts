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
  buildLeagueTabs,
  getLeagueSettingsAccess,
  getLeagueTabFromSearch,
  getSocialTabHref,
  groupLeagueTabs,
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
  const currentMember = members.find((member) => member.userId === currentUserId);
  const access = getLeagueSettingsAccess(league, currentMember, currentUserId);
  const { isAdmin, canAccessCompetitionRules } = access;
  const [activeTab, setActiveTab] = useState<TabType>(
    () =>
      getLeagueTabFromSearch(initialTab ?? requestedTab, canAccessCompetitionRules) ?? 'overview'
  );
  const socialUnread = useLeagueSocialUnread(league.id, currentUserId);
  const hasReconciledUrl = useRef(false);

  const selectedPlayerId = searchParams?.get('playerId') ?? null;
  const selectedPlayerOwnerMemberId = searchParams?.get('ownerMemberId') ?? null;
  const selectedPosition = searchParams?.get('position') ?? null;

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

  const tabGroups = groupLeagueTabs(
    buildLeagueTabs({ leagueId: league.id, socialUnread, access, tradeBadgeCount })
  );

  return {
    activeTab,
    handleTabChange,
    tabGroups,
    currentMember,
    isAdmin,
    canAccessCompetitionRules,
    selectedPlayerId,
    selectedPlayerOwnerMemberId,
    selectedPosition,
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
