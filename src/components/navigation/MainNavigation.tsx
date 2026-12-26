'use client';

import { useEffect, useState, type ReactNode } from 'react';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { AnimatePresence, motion } from 'framer-motion';

import { useAuth } from '@/contexts/AuthContext';
import { StatlyWordmark } from '@/components/brand/StatlyWordmark';
import { LeagueChatLauncherSlot } from '@/components/league/social/LeagueSocialWidgetProvider';
import PlayerSearch from '@/components/players/PlayerSearch';
import { AlertContainer, useAlert } from '@/components/ui/Alert';
import { buttonStyles, focusInset, noTilt } from '@/components/ui/controlStyles';
import { logger } from '@/lib/logger';
import { cn } from '@/lib/utils';

import { AccountMenu, MobileAccountCard } from './AccountMenu';
import { GlobalNotificationBell } from './GlobalNotificationBell';
import LeagueSwitcher from './LeagueSwitcher';

import { NavDropdown } from './NavDropdown';
import { StatlyProductBar, StatlyProductList } from './StatlyProductNav';
import { TabText } from './TabText';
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
  const { user, initialUserId, logout, loading } = useAuth();
  const isAuthenticated = Boolean(user || (loading && initialUserId));
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const { alerts, removeAlert, error: showError } = useAlert();

  useEffect(() => {
    setIsMobileOpen(false);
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

  // The signed-in bar also holds search and the league switcher, which fit beside every link from
  // xl (1280px); below that they move into the menu. A visitor's shorter bar fits from lg.
  const barFrom = isAuthenticated
    ? { show: 'xl:flex', hide: 'xl:hidden' }
    : { show: 'lg:flex', hide: 'lg:hidden' };
  const brandHref = isAuthenticated ? '/dashboard' : '/';
  const showLeagueSwitcher = Boolean(user) && shouldShowLeagueSwitcher(pathname);
  const signedInNavigationItems = showBasketball
    ? primaryNavigationItems
    : primaryNavigationItems.filter((item) => item.href !== '/basketball');
  const desktopNavigationItems = isAuthenticated ? signedInNavigationItems : publicNavigationItems;
  if (isDraftHubPath(pathname)) {
    return null;
  }

  return (
    <>
      <AlertContainer alerts={alerts} onRemove={removeAlert} />

      <StatlyProductBar
        current="fantasy"
        currentHref={brandHref}
        className="max-w-[var(--app-shell-max-width)] lg:px-8"
      />
      <header
        data-sticky-header="app"
        className="ground-white sticky top-0 z-50 border-b border-border print:hidden"
        role="banner"
      >
        <div className="mx-auto grid h-16 w-full max-w-[var(--app-shell-max-width)] grid-cols-[minmax(0,max-content)_minmax(0,1fr)_minmax(0,max-content)] items-center gap-3 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <Link href={brandHref} aria-label="Statly" className="flex min-w-0 items-center">
              <StatlyWordmark className="mr-4" />
            </Link>
          </div>

          <nav
            aria-label="Main"
            className={cn('hidden min-w-0 items-center justify-center gap-1', barFrom.show)}
          >
            <div className="inline-flex items-center gap-1">
              {desktopNavigationItems.map((item) => {
                const isActive = isNavActive(pathname, item.href);
                return (
                  <Link
                    key={item.name}
                    href={item.href}
                    aria-current={isActive ? 'page' : undefined}
                    className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-none border-b-[3px] px-3 py-2 text-sm transition ${focusInset} ${
                      isActive
                        ? 'border-primary font-bold text-primary'
                        : 'border-transparent font-semibold text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <TabText text={item.name} />
                  </Link>
                );
              })}
            </div>
            {user ? <NavDropdown item={toolsNavigationItem} pathname={pathname} /> : null}
          </nav>

          <div className="col-start-3 flex min-w-0 items-center justify-self-end gap-2">
            {user ? (
              <div className={cn('hidden', barFrom.show)}>
                <PlayerSearch
                  placeholder="Search players"
                  size="md"
                  variant="default"
                  className="w-40 2xl:w-56"
                />
              </div>
            ) : null}

            {showLeagueSwitcher ? (
              <div className={cn('hidden', barFrom.show)}>
                <LeagueSwitcher />
              </div>
            ) : null}

            {user ? <LeagueChatLauncherSlot /> : null}

            {/* The menu has no notifications, so the bell stays in the bar at every width. */}
            {user ? <GlobalNotificationBell currentUserId={user.uid} /> : null}

            <div className={cn('hidden', barFrom.show)}>
              {user ? (
                <AccountMenu
                  user={user}
                  links={[
                    { href: '/dashboard', label: 'Dashboard' },
                    { href: '/account', label: 'Account settings' },
                    { href: '/help', label: 'Help' },
                  ]}
                  onSignOut={() => {
                    void handleLogout();
                  }}
                  isLoggingOut={isLoggingOut}
                  disabled={isLoggingOut || loading}
                />
              ) : isAuthenticated ? null : (
                <Link href="/login" className={buttonStyles({ variant: 'primary' })}>
                  Sign in
                </Link>
              )}
            </div>

            <button
              type="button"
              onClick={() => setIsMobileOpen((open) => !open)}
              className={cn(buttonStyles(), 'size-11 px-0', barFrom.hide)}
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
        </div>

        <AnimatePresence>
          {isMobileOpen ? (
            <motion.nav
              id="mobile-main-navigation"
              aria-label="Menu"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className={cn(
                // Taller than a short window once open, so the menu itself scrolls. 45px is the links
                // row above the header.
                'ground-white max-h-[calc(100dvh-4rem-45px)] overflow-y-auto border-t border-border bg-card',
                barFrom.hide
              )}
            >
              <div className="space-y-4 px-4 py-4">
                {isAuthenticated ? (
                  <>
                    {user ? (
                      <div className="rounded-lg border border-border bg-muted p-4">
                        <p className="text-xs font-semibold text-muted-foreground">Quick actions</p>
                        <div className="mt-3 space-y-3">
                          <PlayerSearch placeholder="Search players" size="md" variant="default" />
                          {showLeagueSwitcher ? <LeagueSwitcher /> : null}
                        </div>
                      </div>
                    ) : null}

                    <div className="rounded-lg border border-border bg-card p-2">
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
                                <span className="mt-1 block text-xs leading-5 text-muted-foreground">
                                  {item.description}
                                </span>
                              </span>
                            </Link>
                          );
                        })}
                      </div>
                    </div>

                    <div className="rounded-lg border border-border bg-card p-2">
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
                                <span className="mt-1 block text-xs leading-5 text-muted-foreground">
                                  {item.description}
                                </span>
                              </span>
                            </Link>
                          );
                        })}
                      </div>
                    </div>

                    <StatlyProductList current="fantasy" onSelect={() => setIsMobileOpen(false)} />

                    {user ? (
                      <MobileAccountCard
                        user={user}
                        links={[
                          { href: '/dashboard', label: 'Dashboard' },
                          { href: '/account', label: 'Account settings' },
                        ]}
                        onNavigate={() => setIsMobileOpen(false)}
                        onSignOut={() => {
                          void handleLogout();
                        }}
                        isLoggingOut={isLoggingOut}
                        disabled={isLoggingOut || loading}
                      />
                    ) : null}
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
                            <span className="mt-1 block text-xs leading-5 text-muted-foreground">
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
                        className={cn(buttonStyles(), noTilt, 'mb-2 flex w-full')}
                      >
                        Open Fantasy
                      </Link>
                      <Link
                        href="/login"
                        onClick={() => setIsMobileOpen(false)}
                        className={cn(buttonStyles({ variant: 'primary' }), noTilt, 'flex w-full')}
                      >
                        Sign in
                      </Link>
                    </div>
                  </div>
                )}
                {!isAuthenticated ? (
                  <StatlyProductList current="fantasy" onSelect={() => setIsMobileOpen(false)} />
                ) : null}
              </div>
            </motion.nav>
          ) : null}
        </AnimatePresence>
      </header>
    </>
  );
}
