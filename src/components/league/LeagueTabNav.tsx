'use client';

import Link from 'next/link';

import { preloadLeagueTab } from './leagueTabPanels';
import { getTabOptionLabel, type TabGroup, type TabType } from './leagueTabModel';

interface LeagueTabNavProps {
  activeTab: TabType;
  tabGroups: TabGroup[];
  onTabChange: (tabId: TabType) => void;
}

/** League section menu: a select on small screens, grouped tab buttons from md up. */
export function LeagueTabNav({ activeTab, tabGroups, onTabChange }: LeagueTabNavProps) {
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
            className="block h-11 w-full rounded-md border border-border bg-card px-3 text-sm font-semibold text-foreground focus:border-brand-bar focus:outline-none focus:ring-2 focus:ring-brand-bar/25"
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

        <div className="hidden max-w-full overflow-x-auto overscroll-x-contain px-2 md:flex [scrollbar-width:thin]">
          {tabGroups.map((group, groupIndex) => (
            <div
              key={group.id}
              role="group"
              aria-label={`${group.name} sections`}
              className="flex shrink-0"
            >
              {groupIndex > 0 && (
                <span aria-hidden="true" className="mx-2 my-3.5 w-px shrink-0 bg-border" />
              )}
              {group.tabs.map((tab) => {
                const isActive = activeTab === tab.id;
                const tabClassName = `scroll-mx-3 inline-flex h-12 shrink-0 items-center justify-center border-b-2 px-3 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-bar ${
                  isActive
                    ? 'border-brand-bar text-foreground'
                    : 'border-transparent text-muted-foreground hover:border-border hover:text-foreground'
                }`;
                const tabContent = (
                  <span className="flex items-center gap-1.5">
                    <span>{tab.name}</span>
                    {tab.badge ? (
                      <span className="min-w-5 rounded-sm bg-primary px-1.5 text-center text-xs font-bold leading-5 text-primary-foreground">
                        <span aria-hidden="true">{tab.badge}</span>
                        <span className="sr-only">
                          {' '}
                          {tab.badge} {tab.badgeLabel ?? 'unread'}
                        </span>
                      </span>
                    ) : null}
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
            </div>
          ))}
        </div>
      </nav>
    </div>
  );
}
