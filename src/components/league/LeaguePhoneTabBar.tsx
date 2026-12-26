'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';

import { RowChevron } from '@/components/ui/RowChevron';
import Modal from '@/components/ui/Modal';
import StatlyIcon, { type StatlyIconName } from '@/components/ui/StatlyIcon';
import { focusInset } from '@/components/ui/controlStyles';
import { useIsPhone } from '@/hooks/useIsPhone';
import { useKeyboardOpen } from '@/hooks/useKeyboardOpen';
import { cn } from '@/lib/utils';

import { preloadLeagueTab } from './leagueTabPanels';
import { partitionLeagueTabs, type Tab, type TabGroup, type TabType } from './leagueTabModel';
import { TabBadge } from './TabBadge';

const TAB_ICONS: Partial<Record<TabType, StatlyIconName>> = {
  overview: 'home',
  lineup: 'team',
  matchups: 'footy',
  waivers: 'claim',
  players: 'players',
  draft: 'draft',
  teams: 'team',
};

interface LeaguePhoneTabBarProps {
  activeTab: TabType;
  tabGroups: TabGroup[];
  onTabChange: (tabId: TabType) => void;
  preDraft?: boolean;
}

/** The league's sections on a phone: four along the bottom edge, the rest in a sheet under More. */
export function LeaguePhoneTabBar({
  activeTab,
  tabGroups,
  onTabChange,
  preDraft,
}: LeaguePhoneTabBarProps) {
  const [isMoreOpen, setIsMoreOpen] = useState(false);
  const isPhone = useIsPhone();
  const keyboardOpen = useKeyboardOpen();
  // Turning the phone can reach the wider layout, which has its own More menu.
  if (isMoreOpen && !isPhone) setIsMoreOpen(false);
  const { primaryTabs, overflowGroups } = partitionLeagueTabs(tabGroups, { preDraft, phone: true });
  const overflowTabs = overflowGroups.flatMap((group) => group.tabs);
  const activeOverflowTab = overflowTabs.find((tab) => tab.id === activeTab);
  const overflowBadgeTotal = overflowTabs.reduce((sum, tab) => sum + (tab.badge ?? 0), 0);

  const choose = (tabId: TabType) => {
    setIsMoreOpen(false);
    onTabChange(tabId);
    // Each section starts at its top, as a tab in an app does.
    window.scrollTo({ top: 0 });
  };

  const renderTab = (tab: Tab, className: string, content: ReactNode) => {
    const current = tab.id === activeTab ? 'page' : undefined;
    return tab.href ? (
      <Link
        href={tab.href}
        aria-current={current}
        className={className}
        onClick={() => setIsMoreOpen(false)}
      >
        {content}
      </Link>
    ) : (
      <button
        type="button"
        aria-current={current}
        className={className}
        onClick={() => choose(tab.id)}
        onPointerDown={() => void preloadLeagueTab(tab.id)}
      >
        {content}
      </button>
    );
  };

  return (
    <>
      <nav
        // Without the attribute nothing on the page leaves room for the bar.
        data-phone-tab-bar={keyboardOpen ? undefined : ''}
        hidden={keyboardOpen}
        aria-label="League tabs"
        className="fixed inset-x-0 bottom-0 z-40 m-0 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] md:hidden print:hidden"
      >
        <ul className="grid grid-cols-5">
          {primaryTabs.map((tab) => (
            <li key={tab.id}>
              {renderTab(
                tab,
                barItemClassName(tab.id === activeTab),
                <BarItem icon={TAB_ICONS[tab.id] ?? 'home'} label={tab.name}>
                  {tab.badge ? <TabBadge count={tab.badge} label={tab.badgeLabel} /> : null}
                </BarItem>
              )}
            </li>
          ))}
          <li>
            <button
              type="button"
              aria-haspopup="dialog"
              aria-expanded={isMoreOpen}
              aria-current={activeOverflowTab ? 'page' : undefined}
              className={barItemClassName(Boolean(activeOverflowTab))}
              onClick={() => setIsMoreOpen(true)}
            >
              <BarItem icon="more" label="More">
                {overflowBadgeTotal > 0 ? (
                  <TabBadge count={overflowBadgeTotal} label="new" />
                ) : null}
              </BarItem>
            </button>
          </li>
        </ul>
      </nav>

      <Modal
        isOpen={isMoreOpen}
        onClose={() => setIsMoreOpen(false)}
        title="More"
        variant="bottom-sheet"
        zIndex={60}
        contentClassName="mx-0 mb-0 max-w-none rounded-b-none pb-[env(safe-area-inset-bottom)]"
      >
        <div className="-mx-2 space-y-4">
          {overflowGroups.map((group) => (
            <section key={group.id} aria-label={group.name}>
              <p className="px-2 pb-1 text-xs font-semibold text-muted-foreground">{group.name}</p>
              <ul className="border-t border-border">
                {group.tabs.map((tab) => (
                  <li key={tab.id} className="border-b border-border">
                    {renderTab(
                      tab,
                      cn(
                        'flex min-h-11 w-full items-center justify-between gap-3 px-2 text-left font-display text-base font-semibold text-foreground',
                        focusInset,
                        tab.id === activeTab && 'highlighter'
                      ),
                      <>
                        <span>{tab.name}</span>
                        <span className="flex items-center gap-2">
                          {tab.badge ? <TabBadge count={tab.badge} label={tab.badgeLabel} /> : null}
                          <RowChevron />
                        </span>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </Modal>
    </>
  );
}

function barItemClassName(isActive: boolean): string {
  return cn(
    'flex min-h-14 w-full cursor-pointer flex-col items-center justify-center gap-0.5 border-t-[3px] px-1 pb-[3px] font-display text-[0.6875rem] font-semibold',
    focusInset,
    isActive ? 'border-product-ring text-primary' : 'border-transparent text-muted-foreground'
  );
}

function BarItem({
  icon,
  label,
  children,
}: {
  icon: StatlyIconName;
  label: string;
  children?: ReactNode;
}) {
  return (
    <>
      <span className="relative">
        <StatlyIcon name={icon} className="size-6" />
        {children ? <span className="absolute -top-1.5 left-4 flex">{children}</span> : null}
      </span>
      <span>{label}</span>
    </>
  );
}
