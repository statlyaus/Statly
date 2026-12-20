'use client';

import type { ReactElement } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { TabText } from '@/components/navigation/TabText';
import { focusInset } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

const AFL_TRADES_TABS = [
  { href: '/afl', label: 'Overview', id: 'overview' },
  { href: '/afl/trades', label: 'Every trade', id: 'trades' },
  {
    href: '/afl/trades/general-managers',
    label: 'General managers',
    phoneLabel: 'Managers',
    id: 'general-managers',
  },
  { href: '/afl/trades/method', label: 'Method', id: 'method' },
  { href: '/afl/stories/jeremy-cameron', label: 'Stories', id: 'stories' },
] as const;

type TabId = (typeof AFL_TRADES_TABS)[number]['id'];

function activeTabFor(pathname: string): TabId | null {
  if (pathname === '/afl') return 'overview';
  if (
    pathname === '/afl/trades/general-managers' ||
    pathname.startsWith('/afl/trades/general-managers/')
  ) {
    return 'general-managers';
  }
  if (pathname === '/afl/trades/method' || pathname.startsWith('/afl/trades/method/')) {
    return 'method';
  }
  if (pathname === '/afl/stories' || pathname.startsWith('/afl/stories/')) {
    return 'stories';
  }
  if (pathname === '/afl/trades' || pathname.startsWith('/afl/trades/')) {
    return 'trades';
  }
  return null;
}

/** Contextual section bar for the AFL Trades hub, sitting directly under the cobalt Statly bar. */
export function AflTradesSubNav(): ReactElement {
  const pathname = usePathname() ?? '';
  const activeId = activeTabFor(pathname);

  return (
    <nav
      aria-label="AFL Trades sections"
      className="border-b border-border bg-background print:hidden"
    >
      <div className="mx-auto flex max-w-6xl items-center gap-6 overflow-x-auto px-4 [scrollbar-width:thin] sm:px-6 lg:px-10">
        {AFL_TRADES_TABS.map((tab) => {
          const active = tab.id === activeId;
          const phoneLabel = 'phoneLabel' in tab ? tab.phoneLabel : null;
          return (
            <Link
              key={tab.id}
              href={tab.href}
              aria-current={active ? 'page' : undefined}
              aria-label={phoneLabel ? tab.label : undefined}
              className={cn(
                'relative -mx-1 inline-flex min-h-11 shrink-0 items-center border-b-[3px] px-1 font-display text-sm whitespace-nowrap transition',
                active
                  ? 'border-primary font-extrabold text-foreground'
                  : 'border-transparent font-semibold text-muted-foreground hover:text-foreground',
                focusInset
              )}
            >
              {phoneLabel ? (
                <>
                  <TabText text={phoneLabel} className="inline-flex sm:hidden" />
                  <TabText text={tab.label} className="hidden sm:inline-flex" />
                </>
              ) : (
                <TabText text={tab.label} />
              )}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
