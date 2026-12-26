'use client';

import { Fragment } from 'react';
import Link from 'next/link';
import { Menu, MenuButton, MenuItem, MenuItems, MenuSeparator } from '@headlessui/react';

import { floatingStyles, focusInset, menuItemStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { TabBadge } from './LeagueTabBadge';
import { preloadLeagueTab } from './leagueTabPanels';
import type { Tab, TabGroup, TabType } from './leagueTabModel';

/** The More menu for sections that do not fit in the tab row. */
export function LeagueTabOverflowMenu({
  activeTab,
  activeOverflowTab,
  overflowGroups,
  onTabChange,
}: {
  activeTab: TabType;
  activeOverflowTab: Tab | undefined;
  overflowGroups: TabGroup[];
  onTabChange: (tabId: TabType) => void;
}) {
  const overflowBadgeTotal = overflowGroups.reduce(
    (sum, group) => sum + group.tabs.reduce((groupSum, tab) => groupSum + (tab.badge ?? 0), 0),
    0
  );

  return (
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
                      {tab.badge ? <TabBadge count={tab.badge} label={tab.badgeLabel} /> : null}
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
  );
}
