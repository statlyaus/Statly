import type { ReactNode } from 'react';

import Link from 'next/link';

import { StatlyWordmark } from '@/components/brand/StatlyWordmark';
import { NavigationProgress } from '@/components/navigation/NavigationProgress';
import { PublicNavigation } from '@/components/navigation/PublicNavigation';
import { focusOutline } from '@/components/ui/controlStyles';

/** Footer: logo, then secondary navigation, then legal pages, each its own labelled group. */
const footerGroups = [
  {
    label: 'Methods',
    links: [
      { href: '/afl/trades/method', label: 'How trades are valued' },
      // "Outcomes methodology" (/draft/outcomes/methodology) is hidden with the rest of the draft
      // record until a reviewed factual release is published (runbook, "Publishing the draft record").
    ],
  },
  {
    label: 'Legal',
    links: [
      { href: '/privacy', label: 'Privacy Policy' },
      { href: '/terms', label: 'Terms of Service' },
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
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 text-sm sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:gap-12 sm:px-6 lg:px-10">
            <div className="flex flex-col gap-3">
              <p>
                <StatlyWordmark />
              </p>
              <p className="text-muted-foreground">&copy; {new Date().getFullYear()} Statly</p>
            </div>
            {footerGroups.map((group) => (
              <nav key={group.label} aria-label={group.label}>
                <h2 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                  {group.label}
                </h2>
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
        </footer>
      </div>
    </>
  );
}
