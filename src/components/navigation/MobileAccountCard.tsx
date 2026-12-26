'use client';

import type { ReactElement } from 'react';
import Link from 'next/link';

import { buttonStyles, noTilt } from '@/components/ui/controlStyles';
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

export const LEGAL_ACCOUNT_LINKS: readonly AccountMenuLink[] = [
  { href: '/privacy', label: 'Privacy' },
  { href: '/terms', label: 'Terms' },
  { href: '/data-deletion', label: 'Delete account' },
] as const;

export function resolveAccountSummary(user: AccountMenuUser) {
  const label = user.displayName || user.email || 'Account';
  const email =
    user.displayName && user.email && user.displayName !== user.email ? user.email : null;
  const signInMethod = formatSignInMethod(user.providerIds ? [...user.providerIds] : undefined);
  const initial = label.charAt(0).toUpperCase() || 'S';
  return { label, email, signInMethod, initial };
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
    <div className="border border-border bg-muted p-4">
      <div className="flex items-center gap-3">
        <AccountAvatar
          photoURL={user.photoURL ?? null}
          initial={initial}
          className="h-10 w-10 rounded-full bg-foreground text-sm font-semibold text-background"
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
