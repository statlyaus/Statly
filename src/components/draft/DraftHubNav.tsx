'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { draftHubSubtlePanelClass } from '@/components/draft/draftHubChrome';
import { chipStyles, focusInset } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

export function DraftHubNav() {
  const pathname = usePathname() ?? '';
  const outcomesActive = pathname === '/draft/outcomes' || pathname.startsWith('/draft/outcomes/');
  const methodologyActive =
    pathname === '/draft/trades/methodology' || pathname.startsWith('/draft/trades/methodology/');
  const tradesActive =
    !methodologyActive && (pathname === '/draft/trades' || pathname.startsWith('/draft/trades/'));
  const draftsActive = pathname === '/draft/drafts' || pathname.startsWith('/draft/drafts/');
  const clubsActive = pathname === '/draft/clubs' || pathname.startsWith('/draft/clubs/');
  const sections = [
    {
      href: '/draft/outcomes',
      label: 'Outcomes',
      active: outcomesActive,
    },
    {
      href: '/draft/trades',
      label: 'Trade archive',
      active: tradesActive,
    },
    {
      href: '/draft/drafts',
      label: 'Draft history',
      active: draftsActive,
    },
    {
      href: '/draft/clubs',
      label: 'Club histories',
      active: clubsActive,
    },
    {
      href: '/draft/trades/methodology',
      label: 'Methodology & status',
      active: methodologyActive,
    },
  ] as const;

  return (
    <nav className="mt-5" aria-label="AFL Draft and Trade Outcomes sections">
      <div
        className={`${draftHubSubtlePanelClass} flex items-center gap-1 overflow-x-auto p-1 [scrollbar-width:none] lg:grid lg:grid-cols-5`}
      >
        {sections.map((section) => (
          <Link
            key={section.href}
            href={section.href}
            className={cn(
              chipStyles({ picked: section.active }),
              // Inside the scroll strip a ring 7px out is cut off and covers the next tab, so it is
              // drawn inside the tab instead (Apple, Lockups: room to grow).
              focusInset,
              'flex shrink-0 whitespace-nowrap justify-center px-3 text-center lg:min-w-0'
            )}
            aria-current={section.active ? 'page' : undefined}
          >
            {section.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
