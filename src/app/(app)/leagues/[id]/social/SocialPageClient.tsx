'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { LeaguePhoneTabBar } from '@/components/league/LeaguePhoneTabBar';
import { LeagueTabNav } from '@/components/league/LeagueTabNav';
import {
  SOCIAL_PAGE_VIEWS,
  getSocialTabHref,
  groupLeagueTabs,
  type Tab,
  type TabType,
} from '@/components/league/leagueTabModel';
import { useLeagueSocialUnread } from '@/components/league/useLeagueSocialUnread';
import { LeagueSocialShell, type LeagueSocialView } from '@/components/league/social';
import {
  activityDiscussionContext,
  useLeagueSocialWidget,
} from '@/components/league/social/LeagueSocialWidgetProvider';

const VIEW_TITLES: Record<LeagueSocialView, string> = {
  chat: 'chat',
  board: 'posts',
  activity: 'activity',
};

const VIEW_TO_TAB: Record<LeagueSocialView, TabType> = {
  chat: 'social',
  board: 'posts',
  activity: 'activity',
};

export default function SocialPageClient({
  leagueId,
  leagueName,
  userId,
  initialView,
  initialPostId,
  preDraft,
}: {
  leagueId: string;
  leagueName: string;
  userId: string;
  initialView: LeagueSocialView;
  initialPostId?: string;
  preDraft?: boolean;
}): React.JSX.Element {
  const router = useRouter();
  const social = useLeagueSocialWidget();
  const socialUnread = useLeagueSocialUnread(leagueId, userId);
  const encodedLeagueId = encodeURIComponent(leagueId);
  const leagueTabHref = (tabId: TabType) =>
    tabId === 'overview'
      ? `/leagues/${encodedLeagueId}`
      : `/leagues/${encodedLeagueId}?tab=${tabId}`;

  const tabs: Tab[] = [
    { id: 'overview', name: 'Overview', href: leagueTabHref('overview') },
    { id: 'players', name: 'Players', href: leagueTabHref('players') },
    { id: 'teams', name: 'Teams', href: leagueTabHref('teams') },
    { id: 'lineup', name: 'My Team', href: leagueTabHref('lineup') },
    { id: 'matchups', name: 'Matchups', href: leagueTabHref('matchups') },
    { id: 'standings', name: 'Standings', href: leagueTabHref('standings') },
    { id: 'trades', name: 'Trades', href: leagueTabHref('trades') },
    { id: 'waivers', name: 'Waivers', href: leagueTabHref('waivers') },
    { id: 'draft', name: 'Draft', href: leagueTabHref('draft') },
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
    { id: 'team-settings', name: 'Team settings', href: leagueTabHref('team-settings') },
  ];
  const tabGroups = groupLeagueTabs(tabs);
  const activeTab = VIEW_TO_TAB[initialView];

  const handleTabChange = (tabId: TabType) => {
    if (tabId in SOCIAL_PAGE_VIEWS) {
      router.push(getSocialTabHref(leagueId, tabId as keyof typeof SOCIAL_PAGE_VIEWS));
      return;
    }
    router.push(leagueTabHref(tabId));
  };

  return (
    <div className="bg-background text-foreground md:min-h-screen md:px-6 md:py-6 lg:px-8">
      <div className="mx-auto max-w-6xl md:space-y-4">
        <Link
          href={`/leagues/${encodedLeagueId}`}
          className="inline-flex min-h-10 max-md:hidden items-center gap-2 rounded-cut px-2 text-sm font-semibold text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to {leagueName}
        </Link>
        <LeagueTabNav activeTab={activeTab} tabGroups={tabGroups} onTabChange={handleTabChange} />
        <LeaguePhoneTabBar
          activeTab={activeTab}
          tabGroups={tabGroups}
          onTabChange={handleTabChange}
          preDraft={preDraft}
        />
        <LeagueSocialShell
          leagueId={leagueId}
          currentUserId={userId}
          view={initialView}
          initialPostId={initialPostId}
          onDiscussActivity={(activity) =>
            social.open({ view: 'chat', context: activityDiscussionContext(activity) })
          }
          title={`${leagueName} ${VIEW_TITLES[initialView]}`}
        />
      </div>
    </div>
  );
}
