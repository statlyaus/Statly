'use client';

import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, MenuButton, MenuItem, MenuItems, MenuSeparator } from '@headlessui/react';
import { AnimatePresence, motion } from 'framer-motion';

import SignInExpiredPrompt from '@/components/auth/SignInExpiredPrompt';
import { StatlyWordmark } from '@/components/brand/StatlyWordmark';
import LegalLinks from '@/components/LegalLinks';
import { AccountAvatar } from '@/components/navigation/AccountAvatar';
import {
  StatlyProductList,
  StatlyProductSwitcher,
} from '@/components/navigation/StatlyProductSwitcher';
import {
  STATLY_FANTASY_ORIGIN,
  STATLY_PUBLIC_ORIGIN,
} from '@/components/navigation/statlyProducts';
import { TabText } from '@/components/navigation/TabText';
import { AlertContainer, useAlert } from '@/components/ui/Alert';
import {
  buttonStyles,
  floatingStyles,
  focusInset,
  focusOutline,
  menuItemStyles,
  noTilt,
} from '@/components/ui/controlStyles';
import { SectionErrorBoundary } from '@/components/ui/ErrorBoundary';
import StatlyIcon, { type StatlyIconName } from '@/components/ui/StatlyIcon';
import { useAuth } from '@/contexts/AuthContext';
import { formatSignInMethod } from '@/lib/authSignInMethod';
import { logger } from '@/lib/logger';
import { clearLoginAutoRedirect } from '@/lib/loginLoopGuard';
import { cn } from '@/lib/utils';

interface TippingNavItem {
  readonly href: string;
  readonly label: string;
  readonly description: string;
  readonly icon: StatlyIconName;
}

const TIPPING_NAV_ITEMS: readonly TippingNavItem[] = [
  {
    href: '/tipping/hub',
    label: 'Hub',
    description: 'Active round status, lock times and your comps',
    icon: 'home',
  },
  {
    href: '/tipping/play',
    label: 'My tips',
    description: 'Pick winners and your opening-match margin',
    icon: 'footy',
  },
  {
    href: '/tipping/gauntlet',
    label: 'Gauntlet',
    description: 'Pick one club each round with no repeats',
    icon: 'bolt',
  },
  {
    href: '/tipping/comps',
    label: 'Comps',
    description: 'Ladders, round picks, create or join a comp',
    icon: 'ladder',
  },
] as const;

function isTippingTabActive(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

const footerLink = `inline-flex min-h-11 items-center font-medium underline-offset-4 hover:underline ${focusOutline}`;

/**
 * Standalone shell for signed-in Statly Tipping. Gives tipping its own header, navigation,
 * product switcher and footer completely separate from the Fantasy app chrome.
 */
export function TippingAppShell({ children }: { readonly children: ReactNode }): ReactElement {
  const pathname = usePathname() ?? '';
  const { user, initialUserId, logout, loading } = useAuth();
  const isAuthenticated = Boolean(user || (loading && initialUserId));
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { alerts, removeAlert, error: showError } = useAlert();

  useEffect(clearLoginAutoRedirect, []);

  useEffect(() => {
    const onScroll = () => {
      const isScrolled = window.scrollY > 6;
      setScrolled((prev) => (prev !== isScrolled ? isScrolled : prev));
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setIsMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!isMobileOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsMobileOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isMobileOpen]);

  const handleLogout = async () => {
    try {
      setIsLoggingOut(true);
      await logout();
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- A full load leaves the protected page and drops its client and router-cached data.
      window.location.assign('/login?next=%2Ftipping%2Fhub');
    } catch (error) {
      logger.error('Tipping logout failed', error);
      const message = error instanceof Error ? error.message : 'An unexpected error occurred';
      showError('Sign out failed', message);
    } finally {
      setIsLoggingOut(false);
    }
  };

  const accountLabel = user?.displayName || user?.email || 'Account';
  const accountEmail =
    user?.displayName && user?.email && user.displayName !== user.email ? user.email : null;
  const signInMethod = formatSignInMethod(user?.providerIds);
  const accountInitial = accountLabel.charAt(0).toUpperCase() || 'S';

  return (
    <SectionErrorBoundary name="TippingAppShell">
      <SignInExpiredPrompt />
      <AlertContainer alerts={alerts} onRemove={removeAlert} />

      <div
        data-tipping-shell
        data-product="tipping"
        className="flex min-h-dvh flex-col bg-muted text-foreground"
      >
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-cut focus:border focus:border-border focus:bg-background focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-foreground focus-visible:outline-[3px] focus-visible:outline-dashed focus-visible:outline-ring focus-visible:outline-offset-4"
        >
          Skip to content
        </a>

        <header
          data-sticky-header="tipping"
          className={`ground-sun sticky top-0 z-50 border-b border-transparent print:hidden ${
            scrolled ? 'shadow-md' : ''
          }`}
          role="banner"
        >
          <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-10">
            <div className="flex min-w-0 items-center gap-3">
              <Link
                href="/tipping/hub"
                aria-label="Statly Tipping hub"
                className={`inline-flex min-h-11 shrink-0 items-center ${focusOutline}`}
              >
                <StatlyWordmark className="mr-4 py-2" />
              </Link>
              <span aria-hidden="true" className="hidden h-6 w-px bg-border sm:block" />
              <StatlyProductSwitcher current="tipping" className="hidden sm:inline-flex" />
            </div>

            <nav aria-label="Tipping" className="hidden items-center gap-1 lg:flex">
              {TIPPING_NAV_ITEMS.map((item) => {
                const active = isTippingTabActive(pathname, item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'inline-flex min-h-11 shrink-0 items-center gap-2 rounded-none border-b-[3px] px-3 py-2 text-sm transition',
                      focusInset,
                      active
                        ? 'border-foreground font-bold text-foreground'
                        : 'border-transparent font-semibold text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <StatlyIcon name={item.icon} className="size-4" />
                    <TabText text={item.label} />
                  </Link>
                );
              })}
            </nav>

            <div className="hidden items-center gap-2 lg:flex">
              {user ? (
                <Menu as="div" className="relative">
                  <MenuButton
                    aria-label={`Account menu (${accountLabel})`}
                    className={cn(
                      buttonStyles({ size: 'sm' }),
                      'min-h-11 gap-3 px-2.5 hover:bg-brand-bar-hover'
                    )}
                  >
                    <AccountAvatar
                      photoURL={user.photoURL}
                      initial={accountInitial}
                      className="h-8 w-8 rounded-full bg-foreground text-xs font-bold text-background"
                    />
                    <span className="hidden max-w-[160px] truncate xl:block">{accountLabel}</span>
                    <svg
                      aria-hidden="true"
                      className="h-4 w-4 text-muted-foreground"
                      fill="none"
                      stroke="currentColor"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                        d="M19 9l-7 7-7-7"
                      />
                    </svg>
                  </MenuButton>

                  <MenuItems
                    portal
                    anchor="bottom end"
                    className={cn(
                      floatingStyles(),
                      'z-[120] w-56 origin-top-right overflow-hidden [--anchor-gap:0.5rem] focus:outline-none'
                    )}
                  >
                    <div className="border-b border-border bg-muted px-4 py-3 text-sm">
                      <p className="font-semibold text-foreground">{signInMethod ?? 'Signed in'}</p>
                      <p className="truncate text-muted-foreground">{accountLabel}</p>
                      {accountEmail ? (
                        <p className="truncate text-xs text-muted-foreground">{accountEmail}</p>
                      ) : null}
                    </div>
                    <div className="p-2">
                      <MenuItem>
                        <Link href="/tipping/hub" className={menuItemStyles()}>
                          Tipping hub
                        </Link>
                      </MenuItem>
                      <MenuItem>
                        <Link href="/account" className={menuItemStyles()}>
                          Account settings
                        </Link>
                      </MenuItem>
                      <MenuItem>
                        <Link href="/privacy" className={menuItemStyles()}>
                          Privacy
                        </Link>
                      </MenuItem>
                      <MenuItem>
                        <Link href="/terms" className={menuItemStyles()}>
                          Terms
                        </Link>
                      </MenuItem>
                      <MenuItem>
                        <Link href="/data-deletion" className={menuItemStyles()}>
                          Delete account
                        </Link>
                      </MenuItem>
                      <MenuSeparator className="my-1 border-t border-border" />
                      <MenuItem disabled={isLoggingOut || loading}>
                        <button
                          type="button"
                          className={menuItemStyles()}
                          onClick={() => {
                            void handleLogout();
                          }}
                          disabled={isLoggingOut || loading}
                          aria-busy={isLoggingOut || loading}
                        >
                          {isLoggingOut ? 'Signing out…' : 'Sign out'}
                        </button>
                      </MenuItem>
                    </div>
                  </MenuItems>
                </Menu>
              ) : isAuthenticated ? null : (
                <Link
                  href="/login?next=%2Ftipping%2Fhub"
                  className={buttonStyles({ variant: 'primary', size: 'sm' })}
                >
                  Sign in
                </Link>
              )}
            </div>

            <button
              type="button"
              onClick={() => setIsMobileOpen((open) => !open)}
              className={cn(
                buttonStyles(),
                'ml-auto size-11 px-0 hover:bg-brand-bar-hover lg:hidden'
              )}
              aria-expanded={isMobileOpen}
              aria-controls="mobile-tipping-navigation"
              aria-label={isMobileOpen ? 'Close navigation' : 'Open navigation'}
            >
              <svg
                aria-hidden="true"
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                {isMobileOpen ? (
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M6 18L18 6M6 6l12 12"
                  />
                ) : (
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M4 6h16M4 12h16M4 18h16"
                  />
                )}
              </svg>
            </button>
          </div>

          <AnimatePresence>
            {isMobileOpen ? (
              <motion.nav
                id="mobile-tipping-navigation"
                aria-label="Tipping menu"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="ground-white border-t border-border bg-card lg:hidden"
              >
                <div className="space-y-4 px-4 py-4">
                  <div className="border border-border bg-card p-2">
                    <p className="px-3 pt-2 text-xs font-semibold text-muted-foreground">
                      Statly Tipping
                    </p>
                    <div className="mt-2 space-y-1">
                      {TIPPING_NAV_ITEMS.map((item) => {
                        const active = isTippingTabActive(pathname, item.href);
                        return (
                          <Link
                            key={item.href}
                            href={item.href}
                            onClick={() => setIsMobileOpen(false)}
                            aria-current={active ? 'page' : undefined}
                            className={cn(
                              menuItemStyles(),
                              'items-start gap-3 py-2.5',
                              active ? 'bg-accent text-brand-bar' : 'text-muted-foreground'
                            )}
                          >
                            <span className="mt-0.5 shrink-0">
                              <StatlyIcon name={item.icon} className="size-5" />
                            </span>
                            <span className="min-w-0">
                              <span className="block text-sm font-semibold text-foreground">
                                {item.label}
                              </span>
                              <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">
                                {item.description}
                              </span>
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>

                  <StatlyProductList current="tipping" onSelect={() => setIsMobileOpen(false)} />

                  {user ? (
                    <div className="border border-border bg-muted p-4">
                      <div className="flex items-center gap-3">
                        <AccountAvatar
                          photoURL={user.photoURL}
                          initial={accountInitial}
                          className="h-10 w-10 rounded-full bg-brand-bar text-sm font-semibold text-brand-bar-foreground"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-foreground">
                            {accountLabel}
                          </p>
                          {accountEmail ? (
                            <p className="truncate text-xs text-muted-foreground">{accountEmail}</p>
                          ) : null}
                          <p className="text-xs text-muted-foreground">
                            {signInMethod ?? 'Signed in'}
                          </p>
                        </div>
                      </div>
                      <div className="mt-4 grid gap-2">
                        <Link
                          href="/account"
                          onClick={() => setIsMobileOpen(false)}
                          className={cn(buttonStyles(), noTilt)}
                        >
                          Account settings
                        </Link>
                        <button
                          type="button"
                          onClick={() => {
                            setIsMobileOpen(false);
                            void handleLogout();
                          }}
                          disabled={isLoggingOut || loading}
                          className={cn(buttonStyles(), noTilt)}
                        >
                          {isLoggingOut ? 'Signing out…' : 'Sign out'}
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              </motion.nav>
            ) : null}
          </AnimatePresence>
        </header>

        <main id="main-content" tabIndex={-1} className="w-full min-w-0 flex-1 outline-none">
          <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-10">{children}</div>
        </main>

        <footer className="ground-sun pb-[env(safe-area-inset-bottom)] print:hidden">
          <div className="mx-auto max-w-6xl px-4 py-10 text-sm sm:px-6 lg:px-10">
            <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
              <div className="space-y-2">
                <p className="m-0">
                  <Link
                    href="/tipping/hub"
                    aria-label="Statly Tipping hub"
                    className={`inline-flex min-h-11 items-center rounded-cut ${focusOutline}`}
                  >
                    <StatlyWordmark />
                  </Link>
                </p>
                <p className="m-0 max-w-[42ch] font-sans leading-relaxed text-muted-foreground">
                  AFL footy tipping with private comps, live post-bounce splits and margin
                  tie-breaks.
                </p>
              </div>
              <nav
                aria-label="Statly products"
                className="flex flex-wrap items-center gap-x-6 gap-y-2"
              >
                <Link href={STATLY_PUBLIC_ORIGIN} className={footerLink}>
                  Statly home
                </Link>
                <Link href={`${STATLY_PUBLIC_ORIGIN}/afl`} className={footerLink}>
                  AFL Trades
                </Link>
                <Link href={STATLY_FANTASY_ORIGIN} className={footerLink}>
                  Statly Fantasy
                </Link>
                <Link href="/tipping" className={footerLink}>
                  How tipping works
                </Link>
              </nav>
            </div>
            <div className="mt-8 border-t border-border pt-6">
              <LegalLinks prefix="By using Statly, you agree to our" />
            </div>
          </div>
        </footer>
      </div>
    </SectionErrorBoundary>
  );
}
