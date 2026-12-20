'use client';

import { useEffect, useState, type ReactNode } from 'react';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { Menu, MenuButton, MenuItem, MenuItems, MenuSeparator } from '@headlessui/react';
import { AnimatePresence, motion } from 'framer-motion';

import { useAuth } from '@/contexts/AuthContext';
import { formatSignInMethod } from '@/lib/authSignInMethod';
import { StatlyWordmark } from '@/components/brand/StatlyWordmark';
import PlayerSearch from '@/components/players/PlayerSearch';
import { AlertContainer, useAlert } from '@/components/ui/Alert';
import {
  buttonStyles,
  floatingStyles,
  focusInset,
  menuItemStyles,
  noTilt,
} from '@/components/ui/controlStyles';
import { logger } from '@/lib/logger';
import { cn } from '@/lib/utils';

import { AccountAvatar } from './AccountAvatar';
import { GlobalNotificationBell } from './GlobalNotificationBell';
import LeagueSwitcher from './LeagueSwitcher';

import { NavDropdown } from './NavDropdown';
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
  const [scrolled, setScrolled] = useState(false);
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

  const isTippingPath = pathname === '/tipping' || Boolean(pathname?.startsWith('/tipping/'));
  const brandHref = isTippingPath
    ? isAuthenticated
      ? '/tipping/play'
      : '/'
    : isAuthenticated
      ? '/dashboard'
      : '/';
  const accountLabel = user?.displayName || user?.email || 'Account';
  const accountEmail =
    user?.displayName && user?.email && user.displayName !== user.email ? user.email : null;
  const signInMethod = formatSignInMethod(user?.providerIds);
  const accountInitial = accountLabel.charAt(0).toUpperCase() || 'S';
  const showLeagueSwitcher = !isTippingPath && Boolean(user) && shouldShowLeagueSwitcher(pathname);
  const signedInNavigationItems = showBasketball
    ? primaryNavigationItems
    : primaryNavigationItems.filter((item) => item.href !== '/basketball');
  const fantasyPublicNavigationItems = publicNavigationItems.filter(
    (item) => item.name !== 'Tipping'
  );
  const desktopNavigationItems = isTippingPath
    ? []
    : isAuthenticated
      ? signedInNavigationItems
      : fantasyPublicNavigationItems;
  if (isDraftHubPath(pathname)) {
    return null;
  }

  return (
    <>
      <AlertContainer alerts={alerts} onRemove={removeAlert} />

      <header
        data-sticky-header="app"
        className={`ground-cobalt sticky top-0 z-50 border-b border-transparent print:hidden ${
          scrolled ? 'shadow-md' : ''
        }`}
        role="banner"
      >
        <div className="mx-auto grid h-16 w-full max-w-[var(--app-shell-max-width)] grid-cols-[minmax(0,max-content)_minmax(0,1fr)_minmax(0,max-content)] items-center gap-3 px-4 sm:px-6 lg:px-8">
          <div className="min-w-0">
            <Link href={brandHref} aria-label="Statly" className="flex min-w-0 items-center">
              <StatlyWordmark className="mr-4" />
            </Link>
          </div>

          <nav
            aria-label="Main"
            className="hidden min-w-0 items-center justify-center gap-1 lg:flex"
          >
            <div className="inline-flex min-w-0 max-w-full items-center gap-1 overflow-x-auto [scrollbar-width:none]">
              {desktopNavigationItems.map((item) => {
                const isActive = isNavActive(pathname, item.href);
                return (
                  <Link
                    key={item.name}
                    href={item.href}
                    aria-current={isActive ? 'page' : undefined}
                    className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-none border-b-[3px] px-3 py-2 text-sm transition ${focusInset} ${
                      isActive
                        ? 'border-foreground font-bold text-foreground'
                        : 'border-transparent font-semibold text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <span className="hidden sm:block">{item.icon}</span>
                    <TabText text={item.name} />
                  </Link>
                );
              })}
            </div>
            {user && !isTippingPath ? (
              <NavDropdown item={toolsNavigationItem} pathname={pathname} />
            ) : null}
          </nav>

          <div className="hidden min-w-0 items-center justify-self-end gap-2 lg:flex">
            {user && !isTippingPath ? (
              <div className="block">
                <PlayerSearch
                  placeholder="Search players"
                  size="md"
                  variant="default"
                  className="w-40 xl:w-48 2xl:w-56"
                />
              </div>
            ) : null}

            {showLeagueSwitcher ? (
              <div className="block">
                <LeagueSwitcher />
              </div>
            ) : null}

            {user && !isTippingPath ? <GlobalNotificationBell currentUserId={user.uid} /> : null}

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
                  <span className="hidden max-w-[160px] truncate 2xl:block">{accountLabel}</span>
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
                    {!isTippingPath ? (
                      <MenuItem>
                        <Link href="/dashboard" className={menuItemStyles()}>
                          Dashboard
                        </Link>
                      </MenuItem>
                    ) : null}
                    <MenuItem>
                      <Link href="/account" className={menuItemStyles()}>
                        Account settings
                      </Link>
                    </MenuItem>
                    <MenuItem>
                      <Link href="/help" className={menuItemStyles()}>
                        Help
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
            ) : (
              <Link href="/login" className={buttonStyles({ variant: 'primary' })}>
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
              className="ground-white border-t border-border bg-card lg:hidden"
            >
              <div className="space-y-4 px-4 py-4">
                {user ? (
                  <>
                    {!isTippingPath ? (
                      <>
                        <div className="rounded-lg border border-border bg-muted p-4">
                          <p className="text-xs font-semibold text-muted-foreground">
                            Quick actions
                          </p>
                          <div className="mt-3 space-y-3">
                            <PlayerSearch
                              placeholder="Search players"
                              size="md"
                              variant="default"
                            />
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
                                    <span className="mt-1 block text-xs leading-5 text-muted-foreground">
                                      {item.description}
                                    </span>
                                  </span>
                                </Link>
                              );
                            })}
                          </div>
                        </div>

                        <div className="rounded-lg border border-border bg-card p-2 lg:hidden">
                          <p className="px-3 pt-2 text-xs font-semibold text-muted-foreground">
                            Tools
                          </p>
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
                      </>
                    ) : null}

                    <div className="rounded-lg border border-border bg-muted p-4 lg:hidden">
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
                        {!isTippingPath ? (
                          <Link
                            href="/dashboard"
                            onClick={() => setIsMobileOpen(false)}
                            className={cn(buttonStyles(), noTilt)}
                          >
                            Dashboard
                          </Link>
                        ) : null}
                        <Link
                          href="/account"
                          onClick={() => setIsMobileOpen(false)}
                          className={cn(buttonStyles(), noTilt)}
                        >
                          Account settings
                        </Link>
                        <Link
                          href="/privacy"
                          onClick={() => setIsMobileOpen(false)}
                          className={cn(buttonStyles(), noTilt)}
                        >
                          Privacy
                        </Link>
                        <Link
                          href="/terms"
                          onClick={() => setIsMobileOpen(false)}
                          className={cn(buttonStyles(), noTilt)}
                        >
                          Terms
                        </Link>
                        <Link
                          href="/data-deletion"
                          onClick={() => setIsMobileOpen(false)}
                          className={cn(buttonStyles(), noTilt)}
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
                          className={cn(buttonStyles(), noTilt)}
                        >
                          {isLoggingOut ? 'Signing out…' : 'Sign out'}
                        </button>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="rounded-lg border border-border bg-card p-2">
                    {(!isTippingPath ? fantasyPublicNavigationItems : []).map((item) => {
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
                      {!isTippingPath ? (
                        <Link
                          href="/dashboard"
                          onClick={() => setIsMobileOpen(false)}
                          className={cn(buttonStyles(), noTilt, 'mb-2 flex w-full')}
                        >
                          Open Fantasy
                        </Link>
                      ) : null}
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
              </div>
            </motion.nav>
          ) : null}
        </AnimatePresence>
      </header>
    </>
  );
}
