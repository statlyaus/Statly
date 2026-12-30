'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { LeaguePhoneTabBar } from '@/components/league/LeaguePhoneTabBar';
import { LeagueTabNav } from '@/components/league/LeagueTabNav';
import {
  SOCIAL_PAGE_VIEWS,
  buildLeagueTabs,
  getSocialTabHref,
  groupLeagueTabs,
  type LeagueSettingsAccess,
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
  settingsAccess,
  tradeBadgeCount,
}: {
  leagueId: string;
  leagueName: string;
  userId: string;
  initialView: LeagueSocialView;
  initialPostId?: string;
  preDraft?: boolean;
  settingsAccess: LeagueSettingsAccess;
  /** Trades waiting on this coach, counted as on the league page. */
  tradeBadgeCount?: number;
}): React.JSX.Element {
  const router = useRouter();
  const social = useLeagueSocialWidget();
  const socialUnread = useLeagueSocialUnread(leagueId, userId);
  const encodedLeagueId = encodeURIComponent(leagueId);
  const leagueTabHref = (tabId: TabType) =>
    tabId === 'overview'
      ? `/leagues/${encodedLeagueId}`
      : `/leagues/${encodedLeagueId}?tab=${tabId}`;

  const tabGroups = groupLeagueTabs(
    buildLeagueTabs({ leagueId, socialUnread, access: settingsAccess, tradeBadgeCount }).map(
      (tab) => ({
        ...tab,
        href: tab.href ?? leagueTabHref(tab.id),
      })
    )
  );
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
        <LeagueTabNav
          activeTab={activeTab}
          tabGroups={tabGroups}
          onTabChange={handleTabChange}
          preDraft={preDraft}
        />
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
          onClosePost={() => {
            if (initialPostId)
              router.replace(getSocialTabHref(leagueId, 'posts'), { scroll: false });
          }}
          onDiscussActivity={(activity) =>
            social.open({ view: 'chat', context: activityDiscussionContext(activity) })
          }
          title={`${leagueName} ${VIEW_TITLES[initialView]}`}
        />
      </div>
    </div>
  );
}
