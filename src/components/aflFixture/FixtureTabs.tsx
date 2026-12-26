'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactElement } from 'react';

import { focusInset } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { clubFixtureHref } from './fixtureLinks';
import { useFixturePreferences } from './fixturePreferences';

/** The AFL section's pages: every match, the ladder, and the visitor's own club once chosen. */
export function FixtureTabs(): ReactElement {
  const pathname = usePathname() ?? '';
  const { club } = useFixturePreferences();
  const tabs = [
    { href: '/fixture', label: 'Matches' },
    { href: '/fixture/ladder', label: 'Ladder' },
    ...(club ? [{ href: clubFixtureHref(club), label: club }] : []),
  ];
  return (
    <nav aria-label="AFL fixture sections" className="border-b border-border">
      <ul className="flex gap-6">
        {tabs.map(({ href, label }) => {
          const current =
            pathname === href ||
            // A match's page is under Matches.
            (href === '/fixture' && /^\/fixture\/\d/.test(pathname));
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={pathname === href ? 'page' : current ? 'true' : undefined}
                className={cn(
                  'inline-flex min-h-11 min-w-11 items-center border-b-[3px] font-display text-sm',
                  focusInset,
                  current
                    ? 'border-primary font-extrabold text-foreground'
                    : 'border-transparent font-semibold text-muted-foreground hover:text-foreground'
                )}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
