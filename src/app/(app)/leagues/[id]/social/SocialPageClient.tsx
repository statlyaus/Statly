'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';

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
import { DM_INBOX, LeagueSocialShell, type LeagueSocialView } from '@/components/league/social';
import {
  activityDiscussionContext,
  useLeagueSocialWidget,
} from '@/components/league/social/LeagueSocialWidgetProvider';

/** The history entry's note of the address below it. */
const OPENED_FROM = 'statlyOpenedFrom';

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
  preDraft,
  settingsAccess,
  tradeBadgeCount,
}: {
  leagueId: string;
  leagueName: string;
  userId: string;
  initialView: LeagueSocialView;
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
  const searchParams = useSearchParams();

  /**
   * Gives a discussion or conversation its own address on top of the list it was opened from, so
   * Back returns there. Closing it goes back to that list, or replaces the address when this page
   * was opened straight at the thread.
   */
  function showPlace(view: 'board' | 'chat', key: 'post' | 'dm', value: string | null): void {
    const query = new URLSearchParams(value ? { view, [key]: value } : { view });
    const href = `/leagues/${encodedLeagueId}/social?${query.toString()}`;
    const isThread = value !== null && value !== DM_INBOX;
    if (isThread || (value && !searchParams?.has(key))) {
      const openedFrom = window.location.pathname + window.location.search;
      window.history.pushState({ [OPENED_FROM]: openedFrom }, '', href);
    } else if (window.history.state?.[OPENED_FROM] === href) {
      window.history.back();
    } else {
      window.history.replaceState(null, '', href);
    }
  }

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
          postId={searchParams?.get('post') ?? undefined}
          onPostChange={(postId) => showPlace('board', 'post', postId)}
          dm={searchParams?.get('dm') ?? undefined}
          onDmChange={(dm) => showPlace('chat', 'dm', dm)}
          messageId={searchParams?.get('message') ?? undefined}
          onDiscussActivity={(activity) =>
            social.open({ view: 'chat', context: activityDiscussionContext(activity) })
          }
          title={`${leagueName} ${VIEW_TITLES[initialView]}`}
        />
      </div>
    </div>
  );
}
