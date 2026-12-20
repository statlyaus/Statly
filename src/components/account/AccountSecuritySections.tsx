'use client';

import { useId, type FormEvent, type ReactElement } from 'react';
import type { MultiFactorInfo } from 'firebase/auth';

import {
  alertStyles,
  badgeStyles,
  buttonStyles,
  fieldLabelStyles,
  fieldStyles,
} from '@/components/ui/controlStyles';
import { Spinner } from '@/components/ui/Spinner';
import { cn } from '@/lib/utils';
import { formatAccountDate } from './accountHelpers';
import type { AccountStatusMessage, PendingTotpSetup } from './useAccountSettings';

interface AccountAppleSectionProps {
  isAppleLinked: boolean;
  appleBusy: boolean;
  appleMessage: AccountStatusMessage | null;
  onLinkApple: () => void;
}

export function AccountAppleSection({
  isAppleLinked,
  appleBusy,
  appleMessage,
  onLinkApple,
}: AccountAppleSectionProps): ReactElement {
  return (
    <section
      aria-labelledby="account-apple-heading"
      className="ground-white border border-border bg-card p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="account-apple-heading"
          className="font-display text-lg font-extrabold text-foreground"
        >
          Sign in with Apple
        </h2>
        <span className={badgeStyles({ tone: isAppleLinked ? 'brand' : 'neutral' })}>
          {isAppleLinked ? 'Linked' : 'Not linked'}
        </span>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        {isAppleLinked
          ? 'Your Statly account is linked to Sign in with Apple.'
          : 'Link your Statly account to Sign in with Apple so you can sign in with either method.'}
      </p>

      {appleMessage ? (
        <div
          role={appleMessage.tone === 'error' ? 'alert' : 'status'}
          className={cn('mt-4 p-3 text-sm font-medium', alertStyles({ tone: appleMessage.tone }))}
        >
          {appleMessage.text}
        </div>
      ) : null}

      {!isAppleLinked ? (
        <div className="mt-4">
          <button
            type="button"
            onClick={onLinkApple}
            disabled={appleBusy}
            className={buttonStyles({ variant: 'outline' })}
          >
            {appleBusy ? (
              <>
                <Spinner size="sm" inherit />
                <span>Linking Apple account…</span>
              </>
            ) : (
              <span>Link Sign in with Apple</span>
            )}
          </button>
        </div>
      ) : null}
    </section>
  );
}

interface AccountTotpSectionProps {
  totpFactors: MultiFactorInfo[];
  mfaUnavailableReason: string | null;
  pendingTotp: PendingTotpSetup | null;
  totpCode: string;
  onTotpCodeChange: (value: string) => void;
  totpBusy: boolean;
  totpMessage: AccountStatusMessage | null;
  copiedSecret: boolean;
  onStartTotpSetup: () => void;
  onEnrollTotp: (event: FormEvent<HTMLFormElement>) => void;
  onRemoveTotp: (factor: MultiFactorInfo) => void;
  onCopySecret: () => void;
  onCancelTotpSetup: () => void;
}

export function AccountTotpSection({
  totpFactors,
  mfaUnavailableReason,
  pendingTotp,
  totpCode,
  onTotpCodeChange,
  totpBusy,
  totpMessage,
  copiedSecret,
  onStartTotpSetup,
  onEnrollTotp,
  onRemoveTotp,
  onCopySecret,
  onCancelTotpSetup,
}: AccountTotpSectionProps): ReactElement {
  const totpInputId = useId();
  const cleanTotpDigits = totpCode.replace(/\D/g, '');

  return (
    <section
      aria-labelledby="account-mfa-heading"
      className="ground-white border border-border bg-card p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          id="account-mfa-heading"
          className="font-display text-lg font-extrabold text-foreground"
        >
          Two-factor authentication
        </h2>
        <span className={badgeStyles({ tone: totpFactors.length > 0 ? 'brand' : 'neutral' })}>
          {totpFactors.length > 0 ? 'Enabled' : 'Off'}
        </span>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        Protect your account with a 6-digit code from an authenticator app such as Apple Passwords,
        1Password or Google Authenticator. No SMS required.
      </p>

      {totpMessage ? (
        <div
          role={totpMessage.tone === 'error' ? 'alert' : 'status'}
          className={cn('mt-4 p-3 text-sm font-medium', alertStyles({ tone: totpMessage.tone }))}
        >
          {totpMessage.text}
        </div>
      ) : null}

      {mfaUnavailableReason ? (
        <div className={cn('mt-4 p-3 text-sm', alertStyles({ tone: 'info' }))}>
          {mfaUnavailableReason}
        </div>
      ) : totpFactors.length > 0 ? (
        <ul className="mt-4 divide-y divide-border text-sm">
          {totpFactors.map((factor) => {
            const enrolledOn = formatAccountDate(factor.enrollmentTime);
            return (
              <li
                key={factor.uid}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div>
                  <p className="font-semibold text-foreground">
                    {factor.displayName || 'Authenticator app'}
                  </p>
                  {enrolledOn ? (
                    <p className="text-xs text-muted-foreground">Added {enrolledOn}</p>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveTotp(factor)}
                  disabled={totpBusy}
                  className={buttonStyles({ variant: 'outline', size: 'sm' })}
                >
                  Remove authenticator
                </button>
              </li>
            );
          })}
        </ul>
      ) : pendingTotp ? (
        <form onSubmit={onEnrollTotp} className="mt-4 space-y-4" noValidate>
          <div className="space-y-2 border-t border-border pt-4 text-sm">
            <p className="font-semibold text-foreground">
              1. Add this setup key to your authenticator app
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <code className="select-all border border-border bg-muted px-3 py-2 font-mono text-sm text-foreground">
                {pendingTotp.secretKey}
              </code>
              <button
                type="button"
                onClick={onCopySecret}
                className={buttonStyles({ variant: 'outline', size: 'sm' })}
              >
                {copiedSecret ? 'Setup key copied' : 'Copy setup key'}
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              Or open this setup URI in a password manager:{' '}
              <a href={pendingTotp.qrCodeUrl} className="underline">
                Add to authenticator app
              </a>
            </p>
          </div>

          <div className="space-y-2 border-t border-border pt-4">
            <label htmlFor={totpInputId} className={fieldLabelStyles}>
              <span>2. Enter the 6-digit verification code</span>
              <input
                id={totpInputId}
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                autoCorrect="off"
                spellCheck={false}
                maxLength={6}
                placeholder="000000"
                value={totpCode}
                onChange={(event) =>
                  onTotpCodeChange(event.target.value.replace(/\D/g, '').slice(0, 6))
                }
                className={cn(fieldStyles(), 'max-w-xs tracking-[0.2em] tabular-nums')}
                required
              />
            </label>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={totpBusy || cleanTotpDigits.length !== 6}
              className={buttonStyles({ variant: 'primary' })}
            >
              {totpBusy ? (
                <>
                  <Spinner size="sm" inherit />
                  <span>Verifying code…</span>
                </>
              ) : (
                <span>Enable two-factor authentication</span>
              )}
            </button>
            <button
              type="button"
              onClick={onCancelTotpSetup}
              disabled={totpBusy}
              className={buttonStyles({ variant: 'outline' })}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="mt-4">
          <button
            type="button"
            onClick={onStartTotpSetup}
            disabled={totpBusy}
            className={buttonStyles({ variant: 'primary' })}
          >
            {totpBusy ? (
              <>
                <Spinner size="sm" inherit />
                <span>Starting setup…</span>
              </>
            ) : (
              <span>Set up authenticator app</span>
            )}
          </button>
        </div>
      )}
    </section>
  );
}

interface AccountDeleteSectionProps {
  deleteBusy: boolean;
  deleteError: string | null;
  onDeleteAccount: () => void;
}

export function AccountDeleteSection({
  deleteBusy,
  deleteError,
  onDeleteAccount,
}: AccountDeleteSectionProps): ReactElement {
  return (
    <section
      aria-labelledby="account-delete-heading"
      className="ground-white border-2 border-destructive bg-card p-4 sm:p-6"
    >
      <h2
        id="account-delete-heading"
        className="font-display text-lg font-extrabold text-destructive-text"
      >
        Delete account
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">
        Deleting your account permanently removes your Statly profile and sign-in access. If you
        belong to active or past leagues, your team name is anonymised so league history stays
        intact. A league you own passes to a co-commissioner, or to the manager who joined first.
        You can&apos;t delete your account while one of your drafts is under way. This cannot be
        undone.
      </p>

      {deleteError ? (
        <div
          role="alert"
          className={cn('mt-4 p-3 text-sm font-medium', alertStyles({ tone: 'error' }))}
        >
          {deleteError}
        </div>
      ) : null}

      <div className="mt-4">
        <button
          type="button"
          onClick={onDeleteAccount}
          disabled={deleteBusy}
          className={buttonStyles({ variant: 'danger' })}
        >
          {deleteBusy ? (
            <>
              <Spinner size="sm" inherit />
              <span>Deleting account…</span>
            </>
          ) : (
            <span>Delete account</span>
          )}
        </button>
      </div>
    </section>
  );
}
