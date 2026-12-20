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

/**
 * Contextual section bar for the AFL Trades hub, rendered inside the public site header directly
 * under the cobalt bar whenever the visitor is inside `/afl` or `/afl/*`.
 */
export function AflTradesSubNav(): ReactElement | null {
  const pathname = usePathname() ?? '';
  if (pathname !== '/afl' && !pathname.startsWith('/afl/')) {
    return null;
  }
  const activeId = activeTabFor(pathname);

  return (
    <nav
      aria-label="AFL Trades sections"
      data-afl-subnav=""
      className="ground-white border-b border-border bg-background text-foreground print:hidden"
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-5 gap-y-0 px-4 sm:gap-x-6 sm:px-6 lg:px-10">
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
