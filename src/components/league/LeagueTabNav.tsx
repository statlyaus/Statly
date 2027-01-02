'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { focusInset } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { preloadLeagueTab } from './leagueTabPanels';
import { LEAGUE_PAGE_WIDTH } from './LeagueHeader';
import { TabBadge } from './TabBadge';
import { partitionLeagueTabs, type Tab, type TabGroup, type TabType } from './leagueTabModel';

// The button comes with the page's HTML; the tabs do not wait for its library to respond to taps.
const LeagueTabOverflowMenu = dynamic(() =>
  import('./LeagueTabOverflowMenu').then((module) => module.LeagueTabOverflowMenu)
);

interface LeagueTabNavProps {
  activeTab: TabType;
  tabGroups: TabGroup[];
  onTabChange: (tabId: TabType) => void;
  preDraft?: boolean;
  /** A white bar across the whole page, under the league header; otherwise a bordered box. */
  fullWidth?: boolean;
}

/** League section menu from md up: primary tabs plus a More menu. Phones get `LeaguePhoneTabBar`. */
export function LeagueTabNav({
  activeTab,
  tabGroups,
  onTabChange,
  preDraft,
  fullWidth = false,
}: LeagueTabNavProps) {
  const { primaryTabs, overflowGroups } = partitionLeagueTabs(tabGroups, { preDraft });
  const activeOverflowTab: Tab | undefined = overflowGroups
    .flatMap((group) => group.tabs)
    .find((tab) => tab.id === activeTab);

  return (
    <div className={cn('hidden border-border bg-card md:block', fullWidth ? 'border-b' : 'border')}>
      <nav
        className={fullWidth ? LEAGUE_PAGE_WIDTH : 'max-w-full px-2'}
        aria-label="League sections"
      >
        <div
          className={cn(
            'flex max-w-full items-center gap-1 overflow-x-auto overscroll-x-contain [scrollbar-width:thin]',
            // The first tab's words start where the page's content does.
            fullWidth && '-ml-3'
          )}
        >
          {primaryTabs.map((tab) => {
            const isActive = activeTab === tab.id;
            const tabClassName = cn(
              'scroll-mx-3 inline-flex min-h-12 shrink-0 cursor-pointer items-center justify-center border-b-[3px] px-3 text-sm font-semibold transition-colors',
              focusInset,
              isActive
                ? 'border-product-ring text-foreground'
                : 'border-transparent text-muted-foreground hover:border-border hover:text-foreground'
            );
            const tabContent = (
              <span className="flex items-center gap-1.5">
                <span>{tab.name}</span>
                {tab.badge ? <TabBadge count={tab.badge} label={tab.badgeLabel} /> : null}
              </span>
            );

            if (tab.href) {
              return (
                <Link
                  key={tab.id}
                  href={tab.href}
                  onFocus={(event) => {
                    event.currentTarget.scrollIntoView({
                      block: 'nearest',
                      inline: 'nearest',
                    });
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={tabClassName}
                >
                  {tabContent}
                </Link>
              );
            }

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onTabChange(tab.id)}
                onPointerEnter={() => void preloadLeagueTab(tab.id)}
                onPointerDown={() => void preloadLeagueTab(tab.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    void preloadLeagueTab(tab.id);
                  }
                }}
                onFocus={(event) => {
                  event.currentTarget.scrollIntoView({
                    block: 'nearest',
                    inline: 'nearest',
                  });
                }}
                aria-current={isActive ? 'page' : undefined}
                className={tabClassName}
              >
                {tabContent}
              </button>
            );
          })}

          {overflowGroups.length > 0 && (
            <LeagueTabOverflowMenu
              activeTab={activeTab}
              activeOverflowTab={activeOverflowTab}
              overflowGroups={overflowGroups}
              onTabChange={onTabChange}
            />
          )}
        </div>
      </nav>
    </div>
  );
}
