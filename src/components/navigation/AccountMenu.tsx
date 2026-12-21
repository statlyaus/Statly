'use client';

import type { ReactElement } from 'react';
import Link from 'next/link';
import { Menu, MenuButton, MenuItem, MenuItems, MenuSeparator } from '@headlessui/react';

import {
  buttonStyles,
  floatingStyles,
  menuItemStyles,
  noTilt,
} from '@/components/ui/controlStyles';
import { formatSignInMethod } from '@/lib/authSignInMethod';
import { cn } from '@/lib/utils';

import { AccountAvatar } from './AccountAvatar';

export interface AccountMenuUser {
  readonly displayName?: string | null;
  readonly email?: string | null;
  readonly photoURL?: string | null;
  readonly providerIds?: readonly string[];
}

export interface AccountMenuLink {
  readonly href: string;
  readonly label: string;
}

const LEGAL_ACCOUNT_LINKS: readonly AccountMenuLink[] = [
  { href: '/privacy', label: 'Privacy' },
  { href: '/terms', label: 'Terms' },
  { href: '/data-deletion', label: 'Delete account' },
] as const;

function resolveAccountSummary(user: AccountMenuUser) {
  const label = user.displayName || user.email || 'Account';
  const email =
    user.displayName && user.email && user.displayName !== user.email ? user.email : null;
  const signInMethod = formatSignInMethod(user.providerIds ? [...user.providerIds] : undefined);
  const initial = label.charAt(0).toUpperCase() || 'S';
  return { label, email, signInMethod, initial };
}

/**
 * Shared signed-in account dropdown menu used across both Fantasy and Tipping shells.
 */
export function AccountMenu({
  user,
  links,
  onSignOut,
  isLoggingOut,
  disabled,
  labelBreakpointClass = '2xl:block',
}: {
  readonly user: AccountMenuUser;
  readonly links: readonly AccountMenuLink[];
  readonly onSignOut: () => void;
  readonly isLoggingOut: boolean;
  readonly disabled: boolean;
  readonly labelBreakpointClass?: string;
}): ReactElement {
  const { label, email, signInMethod, initial } = resolveAccountSummary(user);

  return (
    <Menu as="div" className="relative">
      <MenuButton
        aria-label={`Account menu (${label})`}
        className={cn(
          buttonStyles({ size: 'sm' }),
          'min-h-11 gap-3 px-2.5 hover:bg-brand-bar-hover'
        )}
      >
        <AccountAvatar
          photoURL={user.photoURL ?? null}
          initial={initial}
          className="h-8 w-8 rounded-full bg-foreground text-xs font-bold text-background"
        />
        <span className={cn('hidden max-w-[160px] truncate', labelBreakpointClass)}>{label}</span>
        <svg
          aria-hidden="true"
          className="h-4 w-4 text-muted-foreground"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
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
          <p className="truncate text-muted-foreground">{label}</p>
          {email ? <p className="truncate text-xs text-muted-foreground">{email}</p> : null}
        </div>
        <div className="p-2">
          {links.map((link) => (
            <MenuItem key={link.href}>
              <Link href={link.href} className={menuItemStyles()}>
                {link.label}
              </Link>
            </MenuItem>
          ))}
          {LEGAL_ACCOUNT_LINKS.map((link) => (
            <MenuItem key={link.href}>
              <Link href={link.href} className={menuItemStyles()}>
                {link.label}
              </Link>
            </MenuItem>
          ))}
          <MenuSeparator className="my-1 border-t border-border" />
          <MenuItem disabled={disabled}>
            <button
              type="button"
              className={menuItemStyles()}
              onClick={onSignOut}
              disabled={disabled}
              aria-busy={disabled}
            >
              {isLoggingOut ? 'Signing out…' : 'Sign out'}
            </button>
          </MenuItem>
        </div>
      </MenuItems>
    </Menu>
  );
}

/**
 * Shared mobile drawer account summary and actions card used by Fantasy and Tipping shells.
 */
export function MobileAccountCard({
  user,
  links,
  includeLegalLinks = true,
  onNavigate,
  onSignOut,
  isLoggingOut,
  disabled,
}: {
  readonly user: AccountMenuUser;
  readonly links: readonly AccountMenuLink[];
  readonly includeLegalLinks?: boolean;
  readonly onNavigate: () => void;
  readonly onSignOut: () => void;
  readonly isLoggingOut: boolean;
  readonly disabled: boolean;
}): ReactElement {
  const { label, email, signInMethod, initial } = resolveAccountSummary(user);
  const allLinks = includeLegalLinks ? [...links, ...LEGAL_ACCOUNT_LINKS] : links;

  return (
    <div className="border border-border bg-muted p-4 lg:hidden">
      <div className="flex items-center gap-3">
        <AccountAvatar
          photoURL={user.photoURL ?? null}
          initial={initial}
          className="h-10 w-10 rounded-full bg-brand-bar text-sm font-semibold text-brand-bar-foreground"
        />
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-foreground">{label}</p>
          {email ? <p className="truncate text-xs text-muted-foreground">{email}</p> : null}
          <p className="text-xs text-muted-foreground">{signInMethod ?? 'Signed in'}</p>
        </div>
      </div>
      <div className="mt-4 grid gap-2">
        {allLinks.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            onClick={onNavigate}
            className={cn(buttonStyles(), noTilt)}
          >
            {link.label}
          </Link>
        ))}
        <button
          type="button"
          onClick={() => {
            onNavigate();
            onSignOut();
          }}
          disabled={disabled}
          className={cn(buttonStyles(), noTilt)}
        >
          {isLoggingOut ? 'Signing out…' : 'Sign out'}
        </button>
      </div>
    </div>
  );
}
