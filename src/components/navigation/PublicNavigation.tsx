'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** Public links only. The fantasy app is not live, so nothing here points at it. */
const publicLinks = [
  { href: '/', label: 'Home', section: '/' },
  { href: '/afl/trades', label: 'Trades', section: '/afl' },
  {
    href: '/afl/trades/general-managers',
    label: 'General managers',
    // Four tabs do not fit a 360px phone with the full label.
    phoneLabel: 'Managers',
    section: '/afl/trades/general-managers',
  },
  // "Draft record" (/draft/trades, section /draft) is hidden while no reviewed factual release is
  // active: its pages are empty. It returns when one is published (runbook, "Publishing the draft record").
] as const;

// The current tab is bold. An invisible bold copy (generated content, so not part of the link's
// text or name) holds every label at its bold width, so moving between tabs never shifts the row
// (Apple, Lockups: room to grow).
function TabText({ text, className }: { text: string; className?: string }) {
  return (
    <span
      data-text={text}
      className={`flex-col after:invisible after:h-0 after:overflow-hidden after:font-bold after:content-[attr(data-text)] ${className ?? 'inline-flex'}`}
    >
      {text}
    </span>
  );
}

function inSection(pathname: string, section: string): boolean {
  if (section === '/') return pathname === '/';
  return pathname === section || pathname.startsWith(`${section}/`);
}

/** The current tab is the most specific section holding the page: General managers sits inside /afl. */
function currentSection(pathname: string): string | undefined {
  return publicLinks
    .map(({ section }) => section)
    .filter((section) => inSection(pathname, section))
    .sort((left, right) => right.length - left.length)[0];
}

/**
 * Text tabs on the cobalt bar: tint labels, the current section in bold white with a 3px white
 * underline the width of the word, sitting on the bar's bottom edge. Phones put the tabs on their own row under the
 * logo and scroll sideways when they do not fit (style guide, "Navigation"); from `sm` up they sit
 * beside it. Focus is the dashed outline drawn just inside each tab: the bar is the tabs' full
 * height, so an outline outside them would be cut off. The tabs pad 8px each side for it, and the
 * row on phones pads the same so the first tab's outline is not clipped by the scroll.
 *
 * `markCurrentPage={false}` marks no tab: the not-found page belongs to no section, even when the
 * missing address starts like one (/afl/trades/no-such-trade).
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
                className="absolute inset-x-2 bottom-0 h-[3px] bg-foreground"
              />
            ) : null}
          </Link>
        );
      })}
    </div>
  );
}
