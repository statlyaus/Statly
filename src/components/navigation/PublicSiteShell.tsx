import type { ReactNode } from 'react';

import Link from 'next/link';

import { StatlyWordmark } from '@/components/brand/StatlyWordmark';
import { NavigationProgress } from '@/components/navigation/NavigationProgress';
import { PublicNavigation } from '@/components/navigation/PublicNavigation';
import { focusOutline } from '@/components/ui/controlStyles';

/** Footer: brand summary, then Explore, Method and Legal navigation groups. */
const footerGroups = [
  {
    label: 'Explore',
    links: [
      { href: '/', label: 'Home' },
      { href: '/afl/trades', label: 'Every trade' },
      { href: '/afl/trades/general-managers', label: 'General managers' },
      { href: '/afl/stories/jeremy-cameron', label: 'The Jeremy Cameron story' },
      { href: 'https://tipping.statly.com.au', label: 'Tipping' },
    ],
  },
  {
    label: 'Method',
    links: [
      { href: '/afl/trades/method', label: 'How trades are valued' },
      { href: '/afl/trades?year=all&sort=biggest', label: 'Biggest wins' },
      { href: '/afl/trades?year=all', label: 'Latest trades' },
      // "Outcomes methodology" (/draft/outcomes/methodology) is hidden with the rest of the draft
      // record until a reviewed factual release is published (runbook, "Publishing the draft record").
    ],
  },
  {
    label: 'Legal',
    links: [
      { href: '/privacy', label: 'Privacy policy' },
      { href: '/terms', label: 'Terms of service' },
      { href: '/data-deletion', label: 'Data deletion' },
    ],
  },
] as const;

/**
 * The public site's skip link, cobalt header bar, main and footer. The public layout wraps every
 * public page in it, and the root not-found page uses it too: a missing address renders outside the
 * public layout, and a listener still needs the banner, navigation and footer. A missing page is no
 * section's page, so the not-found page passes `markCurrentPage={false}`.
 */
export function PublicSiteShell({
  children,
  markCurrentPage = true,
}: {
  readonly children: ReactNode;
  readonly markCurrentPage?: boolean;
}) {
  return (
    <>
      {/* The skip link opens over the cobalt bar but sits outside its ground, so it takes the bar's
          white for its outline: the root focus colour is cobalt and would vanish there. */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-cut focus:border focus:border-border focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-foreground focus-visible:outline-[3px] focus-visible:outline-dashed focus-visible:outline-brand-bar-foreground focus-visible:outline-offset-4"
      >
        Skip to content
      </a>
      <div className="flex min-h-dvh flex-col">
        {/* The cobalt bar with the Sherrin wordmark, the same as the app's (owner, 2026-11-21). */}
        <header
          data-sticky-header="public"
          className="ground-cobalt sticky top-0 z-40 print:hidden"
        >
          <nav
            aria-label="Primary"
            className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-7 px-4 pt-2 sm:h-16 sm:flex-nowrap sm:px-6 sm:pt-0 lg:px-10"
          >
            <Link
              href="/"
              className={`inline-flex min-h-11 shrink-0 items-center transition hover:opacity-85 ${focusOutline}`}
              aria-label="Statly home"
            >
              <StatlyWordmark className="mr-4 py-3" />
            </Link>
            <span aria-hidden="true" className="hidden h-6 w-px bg-border sm:block" />
            <PublicNavigation markCurrentPage={markCurrentPage} />
          </nav>
          <NavigationProgress />
        </header>
        <main id="main-content" tabIndex={-1} className="w-full min-w-0 flex-1 outline-none">
          {children}
        </main>
        <footer className="ground-cobalt pb-[env(safe-area-inset-bottom)] print:hidden">
          <div className="mx-auto max-w-6xl px-4 py-12 text-sm sm:px-6 lg:px-10">
            <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,1fr))] lg:gap-12">
              <div className="flex flex-col gap-3 sm:col-span-2 lg:col-span-1">
                <p className="m-0">
                  <Link
                    href="/"
                    aria-label="Statly home"
                    className={`inline-flex min-h-11 items-center rounded-cut transition hover:opacity-85 ${focusOutline}`}
                  >
                    <StatlyWordmark />
                  </Link>
                </p>
                <p className="m-0 max-w-[38ch] font-sans leading-relaxed text-muted-foreground">
                  Every AFL trade since 2019, valued by what the players and picks went on to do for
                  the club that got them.
                </p>
                <p className="m-0 font-sans text-xs text-muted-foreground">
                  Values use realised first-stint PAV.
                </p>
              </div>
              {footerGroups.map((group) => (
                <nav key={group.label} aria-label={group.label}>
                  <h2 className="text-xs font-semibold text-muted-foreground">{group.label}</h2>
                  <ul className="mt-2 flex flex-col">
                    {group.links.map((link) => (
                      <li key={link.href}>
                        <Link
                          href={link.href}
                          className={`-mx-2 inline-flex min-h-11 items-center rounded-cut px-2 font-medium underline-offset-4 transition hover:underline ${focusOutline}`}
                        >
                          {link.label}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </nav>
              ))}
            </div>
            <div className="mt-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-border pt-6 font-sans text-xs text-muted-foreground">
              <p className="m-0">&copy; {new Date().getFullYear()} Statly</p>
              <p className="m-0">AFL trade outcomes, 2019 to present</p>
            </div>
          </div>
        </footer>
      </div>
    </>
  );
}
