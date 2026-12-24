'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { STATLY_FANTASY_ORIGIN, STATLY_TIPPING_ORIGIN } from './statlyProducts';
import { TabText } from './TabText';

/** Primary Statly ecosystem links on the public cobalt bar. */
const publicLinks = [
  { href: '/', label: 'Home', section: '/' },
  {
    href: '/afl',
    label: 'AFL Trades',
    phoneLabel: 'Trades',
    section: '/afl',
  },
  {
    href: STATLY_FANTASY_ORIGIN,
    label: 'Fantasy',
    section: '/fantasy',
  },
  {
    href: STATLY_TIPPING_ORIGIN,
    label: 'Tipping',
    section: '/tipping',
  },
  // "Draft record" (/draft/trades, section /draft) is hidden while no reviewed factual release is
  // active: its pages are empty. It returns when one is published (runbook, "Publishing the draft record").
] as const;

function inSection(pathname: string, section: string): boolean {
  if (section === '/') return pathname === '/';
  return pathname === section || pathname.startsWith(`${section}/`);
}

/** The current tab is the most specific section holding the page. */
function currentSection(pathname: string): string | undefined {
  return publicLinks
    .map(({ section }) => section)
    .filter((section) => inSection(pathname, section))
    .sort((left, right) => right.length - left.length)[0];
}

/**
 * Text tabs on the cobalt bar: tint labels, the current section in bold white with a 3px white
 * underline the width of the word, close under it: the bar and the masthead below share one colour, so
 * a line on the bar's bottom edge would float.
 */
export function PublicNavigation({ markCurrentPage = true }: { markCurrentPage?: boolean } = {}) {
  const pathname = usePathname() ?? '';
  const current = markCurrentPage ? currentSection(pathname) : undefined;

  return (
    <div className="-mx-2 -my-1 flex basis-[calc(100%+1rem)] gap-6 overflow-x-auto px-2 py-1 [scrollbar-width:thin] sm:mx-0 sm:my-0 sm:basis-auto sm:gap-7 sm:self-stretch sm:overflow-visible sm:px-0 sm:py-0">
      {publicLinks.map((link) => {
        const { href, label, section } = link;
        const phoneLabel = 'phoneLabel' in link ? link.phoneLabel : null;
        const active = section === current;

        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            aria-label={phoneLabel ? label : undefined}
            className={`relative -mx-2 inline-flex min-h-11 items-center px-2 text-[0.9375rem] whitespace-nowrap transition focus-visible:outline-[3px] focus-visible:outline-offset-[-3px] focus-visible:outline-dashed focus-visible:outline-ring ${
              active ? 'font-bold text-foreground' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {phoneLabel ? (
              <>
                <TabText text={phoneLabel} className="inline-flex sm:hidden" />
                <TabText text={label} className="hidden sm:inline-flex" />
              </>
            ) : (
              <TabText text={label} />
            )}
            {active ? (
              <span
                aria-hidden="true"
                className="absolute inset-x-2 bottom-1 h-[3px] bg-foreground sm:bottom-3"
              />
            ) : null}
          </Link>
        );
      })}
    </div>
  );
}
