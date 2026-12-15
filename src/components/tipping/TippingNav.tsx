'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { focusInset } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

const TABS = [
  { href: '/tipping/play', label: 'My tips' },
  { href: '/tipping/comps', label: 'Comps' },
] as const;

/** The tipping space's own tabs, under the app bar. */
export function TippingNav(): React.JSX.Element {
  const pathname = usePathname() ?? '';
  return (
    <nav aria-label="Tipping" className="border-b border-border bg-background">
      <ul className="mx-auto flex max-w-5xl gap-2 px-4 sm:px-6">
        {TABS.map((tab) => {
          const current = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                aria-current={current ? 'page' : undefined}
                className={cn(
                  'inline-flex min-h-11 items-center border-b-[3px] px-3 font-display text-sm',
                  current
                    ? 'border-primary font-extrabold text-foreground'
                    : 'border-transparent font-semibold text-muted-foreground hover:text-foreground',
                  focusInset
                )}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
