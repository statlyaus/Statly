'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { AnimatePresence, motion } from 'framer-motion';

import { formatSignInMethod, useAuth } from '@/contexts/AuthContext';
import { StatlyWordmark } from '@/components/brand/StatlyWordmark';
import PlayerSearch from '@/components/players/PlayerSearch';
import { AlertContainer, useAlert } from '@/components/ui/Alert';
import { buttonStyles, menuItemStyles } from '@/components/ui/controlStyles';
import { logger } from '@/lib/logger';
import { cn } from '@/lib/utils';

import LeagueSwitcher from './LeagueSwitcher';

import { NavDropdown } from './NavDropdown';
import {
  isDraftHubPath,
  isNavActive,
  primaryNavigationItems,
  publicNavigationItems,
  shouldShowLeagueSwitcher,
  toolsNavigationItem,
} from './navigationConfig';

export { publicNavigationItems };

export default function MainNavigation({
  showBasketball = false,
}: {
  /** Fantasy basketball is private to an allow-list; others never see its link. */
  readonly showBasketball?: boolean;
} = {}): ReactNode {
  const pathname = usePathname();
  const { user, logout, loading } = useAuth();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [isAccountMenuOpen, setIsAccountMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);
  const accountButtonRef = useRef<HTMLButtonElement | null>(null);
  const { alerts, removeAlert, error: showError } = useAlert();

  useEffect(() => {
    const onScroll = () => {
      const isScrolled = window.scrollY > 6;
      setScrolled((prev) => (prev !== isScrolled ? isScrolled : prev));
    };

    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (!isAccountMenuOpen) return;
      const target = event.target as Node | null;
      if (
        accountMenuRef.current &&
        !accountMenuRef.current.contains(target) &&
        accountButtonRef.current &&
        !accountButtonRef.current.contains(target)
      ) {
        setIsAccountMenuOpen(false);
      }
    };

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsAccountMenuOpen(false);
        accountButtonRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [isAccountMenuOpen]);

  useEffect(() => {
    setIsMobileOpen(false);
    setIsAccountMenuOpen(false);
  }, [pathname]);

  const handleLogout = async () => {
    try {
      setIsLoggingOut(true);
      await logout();
      // A full load leaves the protected page and drops its client and router-cached data.
      window.location.assign('/login');
    } catch (error) {
      logger.error('Logout failed', error);
      const message =
        error instanceof Error
          ? error.message
          : typeof error === 'string'
            ? error
            : 'An unexpected error occurred';
      showError('Sign out failed', message);
    } finally {
      setIsLoggingOut(false);
    }
  };

  const brandHref = user ? '/dashboard' : '/';
  const accountLabel = user?.displayName || user?.email || 'Account';
  const accountEmail =
    user?.displayName && user?.email && user.displayName !== user.email ? user.email : null;
  const signInMethod = formatSignInMethod(user?.providerIds);
  const accountInitial = accountLabel.charAt(0).toUpperCase() || 'S';
  const showLeagueSwitcher = Boolean(user) && shouldShowLeagueSwitcher(pathname);
  const signedInNavigationItems = showBasketball
    ? primaryNavigationItems
    : primaryNavigationItems.filter((item) => item.href !== '/basketball');
  const desktopNavigationItems = user ? signedInNavigationItems : publicNavigationItems;
  if (isDraftHubPath(pathname)) {
    return null;
  }

  return (
    <>
      <AlertContainer alerts={alerts} onRemove={removeAlert} />

      <header
        className={`ground-cobalt sticky top-0 z-50 border-b border-transparent print:hidden ${
          scrolled ? 'shadow-md' : ''
        }`}
        role="banner"
      >
        <div
          className={`mx-auto grid h-16 w-full max-w-[var(--app-shell-max-width)] grid-cols-[minmax(0,max-content)_minmax(0,1fr)_minmax(0,max-content)] items-center gap-3 px-4 sm:px-6 lg:px-8 ${
            user
              ? 'lg:grid-cols-[minmax(0,max-content)_minmax(0,1fr)_minmax(0,max-content)_max-content] 2xl:grid-cols-[minmax(0,max-content)_minmax(0,1fr)_minmax(0,max-content)]'
              : ''
          }`}
        >
          <div className="min-w-0">
            <Link href={brandHref} aria-label="Statly" className="flex min-w-0 items-center">
              <StatlyWordmark className="mr-4" />
            </Link>
          </div>

          <nav aria-label="Main" className="hidden min-w-0 items-center justify-center lg:flex">
            <div className="inline-flex min-w-0 max-w-full items-center gap-1 overflow-x-auto [scrollbar-width:none]">
              {desktopNavigationItems.map((item) => {
                const isActive = isNavActive(pathname, item.href);
                return (
                  <Link
                    key={item.name}
                    href={item.href}
                    aria-current={isActive ? 'page' : undefined}
                    className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-none border-b-[3px] px-3 py-2 text-sm transition focus:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      isActive
                        ? 'border-foreground font-bold text-foreground'
                        : 'border-transparent font-semibold text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <span className="hidden sm:block">{item.icon}</span>
                    <span>{item.name}</span>
                  </Link>
                );
              })}
              {user ? <NavDropdown item={toolsNavigationItem} pathname={pathname} /> : null}
            </div>
          </nav>

          <div className="hidden min-w-0 items-center justify-self-end gap-2 lg:flex">
            {user ? (
              <div className="hidden 2xl:block">
                <PlayerSearch
                  placeholder="Search players"
                  size="sm"
                  variant="default"
                  className="w-56"
                  inputClassName="focus:ring-offset-2 focus:ring-offset-background"
                />
              </div>
            ) : null}

            {showLeagueSwitcher ? (
              <div className="hidden 2xl:block">
                <LeagueSwitcher />
              </div>
            ) : null}

            {user ? (
              <div className="relative" ref={accountMenuRef}>
                <button
                  type="button"
                  ref={accountButtonRef}
                  onClick={() => setIsAccountMenuOpen((open) => !open)}
                  className={cn(
                    buttonStyles({ size: 'sm' }),
                    'min-h-11 gap-3 px-2.5 hover:bg-brand-bar-hover'
                  )}
                  aria-expanded={isAccountMenuOpen}
                  aria-controls="account-menu"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-foreground text-xs font-bold text-background">
                    {accountInitial}
                  </span>
                  <span className="hidden max-w-[160px] truncate 2xl:block">{accountLabel}</span>
                  <svg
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
                </button>

                {isAccountMenuOpen ? (
                  <div
                    id="account-menu"
                    className="ground-white absolute right-0 mt-2 w-56 overflow-hidden rounded-md border border-border bg-card shadow-md"
                  >
                    <div className="border-b border-border bg-muted px-4 py-3 text-sm">
                      <p className="font-semibold text-foreground">{signInMethod ?? 'Signed in'}</p>
                      <p className="truncate text-muted-foreground">{accountLabel}</p>
                      {accountEmail ? (
                        <p className="truncate text-xs text-muted-foreground">{accountEmail}</p>
                      ) : null}
                    </div>
                    <div className="p-2">
                      <Link
                        href="/dashboard"
                        className={menuItemStyles()}
                        onClick={() => setIsAccountMenuOpen(false)}
                      >
                        Dashboard
                      </Link>
                      <Link
                        href="/help"
                        className={menuItemStyles()}
                        onClick={() => setIsAccountMenuOpen(false)}
                      >
                        Help
                      </Link>
                      <Link
                        href="/privacy"
                        className={menuItemStyles()}
                        onClick={() => setIsAccountMenuOpen(false)}
                      >
                        Privacy
                      </Link>
                      <Link
                        href="/terms"
                        className={menuItemStyles()}
                        onClick={() => setIsAccountMenuOpen(false)}
                      >
                        Terms
                      </Link>
                      <Link
                        href="/data-deletion"
                        className={menuItemStyles()}
                        onClick={() => setIsAccountMenuOpen(false)}
                      >
                        Delete account
                      </Link>
                      <button
                        type="button"
                        className={menuItemStyles()}
                        onClick={() => {
                          setIsAccountMenuOpen(false);
                          void handleLogout();
                        }}
                        disabled={isLoggingOut || loading}
                        aria-busy={isLoggingOut || loading}
                      >
                        {isLoggingOut ? 'Signing out…' : 'Sign out'}
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : (
              <Link href="/login" className={buttonStyles({ variant: 'primary' })}>
                Sign in
              </Link>
            )}
          </div>

          <button
            type="button"
            onClick={() => setIsMobileOpen((open) => !open)}
            // Player search and the league switcher join the bar only at 2xl, so signed-in
            // managers keep this toggle (and its quick actions) until then.
            className={cn(
              buttonStyles(),
              'ml-auto size-11 px-0 hover:bg-brand-bar-hover',
              user ? '2xl:hidden' : 'lg:hidden'
            )}
            aria-expanded={isMobileOpen}
            aria-controls="mobile-main-navigation"
            aria-label={isMobileOpen ? 'Close navigation' : 'Open navigation'}
          >
            <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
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
              id="mobile-main-navigation"
              aria-label="Menu"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className={`ground-white border-t border-border bg-card ${
                user ? '2xl:hidden' : 'lg:hidden'
              }`}
            >
              <div className="space-y-4 px-4 py-4">
                {user ? (
                  <>
                    <div className="rounded-lg border border-border bg-muted p-4">
                      <p className="text-xs font-semibold text-muted-foreground">Quick actions</p>
                      <div className="mt-3 space-y-3">
                        <PlayerSearch placeholder="Search players" size="md" variant="default" />
                        {showLeagueSwitcher ? <LeagueSwitcher /> : null}
                      </div>
                    </div>

                    <div className="rounded-lg border border-border bg-card p-2 lg:hidden">
                      <p className="px-3 pt-2 text-xs font-semibold text-muted-foreground">
                        Navigate
                      </p>
                      <div className="mt-2 space-y-1">
                        {signedInNavigationItems.map((item) => {
                          const isActive = isNavActive(pathname, item.href);
                          return (
                            <Link
                              key={item.name}
                              href={item.href}
                              onClick={() => setIsMobileOpen(false)}
                              aria-current={isActive ? 'page' : undefined}
                              className={`flex items-start gap-3 rounded-md px-3 py-3 transition ${
                                isActive
                                  ? 'bg-accent text-brand-bar'
                                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                              }`}
                            >
                              <span className="mt-0.5">{item.icon}</span>
                              <span className="min-w-0">
                                <span className="block text-sm font-medium">{item.name}</span>
                                <span className="mt-1 block text-xs leading-5 opacity-80">
                                  {item.description}
                                </span>
                              </span>
                            </Link>
                          );
                        })}
                      </div>
                    </div>

                    <div className="rounded-lg border border-border bg-card p-2 lg:hidden">
                      <p className="px-3 pt-2 text-xs font-semibold text-muted-foreground">Tools</p>
                      <div className="mt-2 space-y-1">
                        {toolsNavigationItem.submenu?.map((item) => {
                          const isActive = isNavActive(pathname, item.href);
                          return (
                            <Link
                              key={item.name}
                              href={item.href}
                              onClick={() => setIsMobileOpen(false)}
                              aria-current={isActive ? 'page' : undefined}
                              className={`flex items-start gap-3 rounded-md px-3 py-3 transition ${
                                isActive
                                  ? 'bg-accent text-brand-bar'
                                  : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                              }`}
                            >
                              <span className="mt-0.5">{item.icon}</span>
                              <span className="min-w-0">
                                <span className="block text-sm font-medium">{item.name}</span>
                                <span className="mt-1 block text-xs leading-5 opacity-80">
                                  {item.description}
                                </span>
                              </span>
                            </Link>
                          );
                        })}
                      </div>
                    </div>

                    <div className="rounded-lg border border-border bg-muted p-4 lg:hidden">
                      <div className="flex items-center gap-3">
                        <span className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-bar text-sm font-semibold text-brand-bar-foreground">
                          {accountInitial}
                        </span>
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
                          href="/dashboard"
                          onClick={() => setIsMobileOpen(false)}
                          className={buttonStyles()}
                        >
                          Dashboard
                        </Link>
                        <Link
                          href="/privacy"
                          onClick={() => setIsMobileOpen(false)}
                          className={buttonStyles()}
                        >
                          Privacy
                        </Link>
                        <Link
                          href="/terms"
                          onClick={() => setIsMobileOpen(false)}
                          className={buttonStyles()}
                        >
                          Terms
                        </Link>
                        <Link
                          href="/data-deletion"
                          onClick={() => setIsMobileOpen(false)}
                          className={buttonStyles()}
                        >
                          Delete account
                        </Link>
                        <button
                          type="button"
                          onClick={() => {
                            setIsMobileOpen(false);
                            void handleLogout();
                          }}
                          disabled={isLoggingOut || loading}
                          className={buttonStyles()}
                        >
                          {isLoggingOut ? 'Signing out…' : 'Sign out'}
                        </button>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="rounded-lg border border-border bg-card p-2">
                    {publicNavigationItems.map((item) => {
                      const isActive = isNavActive(pathname, item.href);
                      return (
                        <Link
                          key={item.name}
                          href={item.href}
                          onClick={() => setIsMobileOpen(false)}
                          aria-current={isActive ? 'page' : undefined}
                          className={`flex items-start gap-3 rounded-md px-3 py-3 transition ${
                            isActive
                              ? 'bg-accent text-brand-bar'
                              : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                          }`}
                        >
                          <span className="mt-0.5">{item.icon}</span>
                          <span className="min-w-0">
                            <span className="block text-sm font-medium">{item.name}</span>
                            <span className="mt-1 block text-xs leading-5 opacity-80">
                              {item.description}
                            </span>
                          </span>
                        </Link>
                      );
                    })}
                    <div className="px-3 pb-3 pt-2">
                      <Link
                        href="/dashboard"
                        onClick={() => setIsMobileOpen(false)}
                        className={cn(buttonStyles(), 'mb-2 flex w-full')}
                      >
                        Open Fantasy
                      </Link>
                      <Link
                        href="/login"
                        onClick={() => setIsMobileOpen(false)}
                        className={cn(buttonStyles({ variant: 'primary' }), 'flex w-full')}
                      >
                        Sign in
                      </Link>
                    </div>
                  </div>
                )}
              </div>
            </motion.nav>
          ) : null}
        </AnimatePresence>
      </header>
    </>
  );
}
