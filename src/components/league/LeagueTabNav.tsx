'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { fieldStyles, focusInset } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { TabBadge } from './LeagueTabBadge';
import { preloadLeagueTab } from './leagueTabPanels';
import {
  getTabOptionLabel,
  partitionLeagueTabs,
  type Tab,
  type TabGroup,
  type TabType,
} from './leagueTabModel';

// The menu's library is not needed to show or use the tabs, so it does not hold them up.
const LeagueTabOverflowMenu = dynamic(
  () => import('./LeagueTabOverflowMenu').then((module) => module.LeagueTabOverflowMenu),
  { ssr: false }
);

interface LeagueTabNavProps {
  activeTab: TabType;
  tabGroups: TabGroup[];
  onTabChange: (tabId: TabType) => void;
  preDraft?: boolean;
}

/** League section menu: a select on small screens, primary tabs plus a More menu from md up. */
export function LeagueTabNav({ activeTab, tabGroups, onTabChange, preDraft }: LeagueTabNavProps) {
  const { primaryTabs, overflowGroups } = partitionLeagueTabs(tabGroups, { preDraft });
  const activeOverflowTab: Tab | undefined = overflowGroups
    .flatMap((group) => group.tabs)
    .find((tab) => tab.id === activeTab);

  return (
    <div className="border border-border bg-card">
      <nav className="max-w-full" aria-label="League sections">
        <div className="p-3 md:hidden">
          <label
            htmlFor="league-section-select"
            className="mb-1.5 block text-sm font-semibold text-foreground"
          >
            League section
          </label>
          <select
            id="league-section-select"
            value={activeTab}
            onChange={(event) => {
              const tabId = event.target.value as TabType;
              onTabChange(tabId);
            }}
            className={cn(fieldStyles(), 'block font-semibold')}
          >
            {tabGroups.map((group) => (
              <optgroup key={group.id} label={group.name}>
                {group.tabs.map((tab) => (
                  <option key={tab.id} value={tab.id}>
                    {getTabOptionLabel(tab)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>

        <div className="hidden max-w-full items-center gap-1 overflow-x-auto overscroll-x-contain px-2 md:flex [scrollbar-width:thin]">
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
