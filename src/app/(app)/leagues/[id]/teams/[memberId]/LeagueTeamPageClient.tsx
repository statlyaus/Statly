'use client';

import { useRouter } from 'next/navigation';

import { LeagueHeader } from '@/components/league/LeagueHeader';
import { LeaguePhoneTabBar } from '@/components/league/LeaguePhoneTabBar';
import { LeagueTabNav } from '@/components/league/LeagueTabNav';
import {
  buildLeagueTabs,
  groupLeagueTabs,
  type LeagueSettingsAccess,
  type TabType,
} from '@/components/league/leagueTabModel';
import { LeagueMyTeamPanel } from '@/components/league/myteam/LeagueMyTeamPanel';
import type { ViewedTeam } from '@/components/league/myteam/myTeamHelpers';
import { useLeagueSocialUnread } from '@/components/league/useLeagueSocialUnread';
import type { League, LeagueMember } from '@/types/leagues';

/** Another coach's team in the league page's frame: the My Team page with nothing to change. */
export default function LeagueTeamPageClient({
  league,
  members,
  userId,
  viewedTeam,
  preDraft,
  settingsAccess,
  tradeBadgeCount,
}: {
  league: League;
  members: LeagueMember[];
  userId: string;
  viewedTeam: ViewedTeam;
  preDraft?: boolean;
  settingsAccess: LeagueSettingsAccess;
  tradeBadgeCount?: number;
}): React.JSX.Element {
  const router = useRouter();
  const socialUnread = useLeagueSocialUnread(league.id, userId);
  const leagueHref = `/leagues/${encodeURIComponent(league.id)}`;
  const tabHref = (tab: TabType) => (tab === 'overview' ? leagueHref : `${leagueHref}?tab=${tab}`);
  const tabGroups = groupLeagueTabs(
    buildLeagueTabs({
      leagueId: league.id,
      socialUnread,
      access: settingsAccess,
      tradeBadgeCount,
    }).map((tab) => ({ ...tab, href: tab.href ?? tabHref(tab.id) }))
  );
  const nav = {
    activeTab: 'teams' as const,
    tabGroups,
    onTabChange: (tab: TabType) => router.push(tabHref(tab)),
    preDraft,
  };

  return (
    <div className="min-h-screen bg-muted px-4 py-3 text-foreground sm:px-6 md:py-6 lg:px-8">
      <div className="mx-auto max-w-[var(--app-shell-max-width)] space-y-4">
        <LeagueHeader league={league} members={members} currentUserId={userId} />
        <LeagueTabNav {...nav} />
        <LeaguePhoneTabBar {...nav} />
        <LeagueMyTeamPanel
          key={viewedTeam.memberId}
          leagueId={league.id}
          currentUserId={userId}
          timeZone={league.timeZone}
          viewedTeam={viewedTeam}
        />
      </div>
    </div>
  );
}
