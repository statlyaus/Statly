'use client';

import type { ReactElement } from 'react';
import Link from 'next/link';
import { Menu, MenuButton, MenuItem, MenuItems, MenuSeparator } from '@headlessui/react';

import { buttonStyles, floatingStyles, menuItemStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { AccountAvatar } from './AccountAvatar';
import {
  LEGAL_ACCOUNT_LINKS,
  resolveAccountSummary,
  type AccountMenuLink,
  type AccountMenuUser,
} from './MobileAccountCard';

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
        className={cn(buttonStyles({ size: 'sm' }), 'min-h-11 gap-3 px-2.5')}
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
          'z-[120] w-56 origin-top-right overflow-hidden [--anchor-gap:1.125rem] focus:outline-none'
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
