'use client';

import { Fragment } from 'react';
import Link from 'next/link';
import { Menu, MenuButton, MenuItem, MenuItems, MenuSeparator } from '@headlessui/react';
import {
  fieldStyles,
  floatingStyles,
  focusInset,
  menuItemStyles,
} from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { preloadLeagueTab } from './leagueTabPanels';
import {
  getTabOptionLabel,
  partitionLeagueTabs,
  type Tab,
  type TabGroup,
  type TabType,
} from './leagueTabModel';

interface LeagueTabNavProps {
  activeTab: TabType;
  tabGroups: TabGroup[];
  onTabChange: (tabId: TabType) => void;
  preDraft?: boolean;
}

function TabBadge({ count, label = 'unread' }: { count: number; label?: string }) {
  return (
    <span className="min-w-5 rounded-sm bg-primary px-1.5 text-center text-xs font-bold leading-5 text-primary-foreground">
      <span aria-hidden="true">{count}</span>
      <span className="sr-only">
        {' '}
        {count} {label}
      </span>
    </span>
  );
}

/** League section menu: a select on small screens, primary tabs plus a More menu from md up. */
export function LeagueTabNav({ activeTab, tabGroups, onTabChange, preDraft }: LeagueTabNavProps) {
  const { primaryTabs, overflowGroups } = partitionLeagueTabs(tabGroups, { preDraft });
  const activeOverflowTab: Tab | undefined = overflowGroups
    .flatMap((group) => group.tabs)
    .find((tab) => tab.id === activeTab);
  const overflowBadgeTotal = overflowGroups.reduce(
    (sum, group) => sum + group.tabs.reduce((groupSum, tab) => groupSum + (tab.badge ?? 0), 0),
    0
  );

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
            <Menu as="div" className="relative shrink-0">
              {({ open }) => (
                <>
                  <MenuButton
                    aria-current={activeOverflowTab ? 'page' : undefined}
                    className={cn(
                      'scroll-mx-3 inline-flex min-h-12 shrink-0 cursor-pointer items-center justify-center gap-1.5 border-b-[3px] px-3 text-sm font-semibold transition-colors',
                      focusInset,
                      activeOverflowTab
                        ? 'border-product-ring text-foreground'
                        : 'border-transparent text-muted-foreground hover:border-border hover:text-foreground'
                    )}
                  >
                    <span>{activeOverflowTab ? `More: ${activeOverflowTab.name}` : 'More'}</span>
                    {overflowBadgeTotal > 0 ? <TabBadge count={overflowBadgeTotal} /> : null}
                    <svg
                      aria-hidden="true"
                      className={cn('size-4 transition-transform', open && 'rotate-180')}
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M19 9l-7 7-7-7"
                      />
                    </svg>
                  </MenuButton>

                  <MenuItems
                    portal
                    anchor="bottom end"
                    className={cn(
                      floatingStyles(),
                      'z-[120] w-64 max-w-[calc(100vw-1rem)] origin-top-right overflow-hidden p-2 [--anchor-gap:0.5rem] focus:outline-none'
                    )}
                  >
                    {overflowGroups.map((group, groupIndex) => (
                      <Fragment key={group.id}>
                        {groupIndex > 0 && <MenuSeparator className="my-1.5 h-px bg-border" />}
                        <div
                          role="presentation"
                          className="px-3 pb-1 pt-1.5 font-display text-[0.6875rem] font-bold uppercase tracking-[0.08em] text-muted-foreground"
                        >
                          {group.name}
                        </div>
                        {group.tabs.map((tab) => {
                          const isActive = activeTab === tab.id;
                          const itemClassName = cn(
                            menuItemStyles(),
                            'justify-between',
                            isActive && 'highlighter'
                          );
                          const itemContent = (
                            <>
                              <span>{tab.name}</span>
                              {tab.badge ? (
                                <TabBadge count={tab.badge} label={tab.badgeLabel} />
                              ) : null}
                            </>
                          );

                          if (tab.href) {
                            return (
                              <MenuItem key={tab.id}>
                                <Link
                                  href={tab.href}
                                  aria-current={isActive ? 'page' : undefined}
                                  className={itemClassName}
                                >
                                  {itemContent}
                                </Link>
                              </MenuItem>
                            );
                          }

                          return (
                            <MenuItem key={tab.id}>
                              <button
                                type="button"
                                onClick={() => onTabChange(tab.id)}
                                onPointerEnter={() => void preloadLeagueTab(tab.id)}
                                onPointerDown={() => void preloadLeagueTab(tab.id)}
                                aria-current={isActive ? 'page' : undefined}
                                className={itemClassName}
                              >
                                {itemContent}
                              </button>
                            </MenuItem>
                          );
                        })}
                      </Fragment>
                    ))}
                  </MenuItems>
                </>
              )}
            </Menu>
          )}
        </div>
      </nav>
    </div>
  );
}
