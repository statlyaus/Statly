'use client';

import { useId, type FormEvent, type ReactElement } from 'react';

import { alertStyles, badgeStyles, buttonStyles, fieldStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import { formatProviderName } from './accountHelpers';
import type { AccountStatusMessage } from './useAccountSettings';

interface AccountDetailsSectionProps {
  displayName: string | null | undefined;
  savedDisplayName: string | null;
  displayNameDraft: string;
  onDisplayNameDraftChange: (value: string) => void;
  onSaveDisplayName: (event: FormEvent<HTMLFormElement>) => void;
  profileBusy: boolean;
  profileMessage: AccountStatusMessage | null;
  email: string | null | undefined;
  emailVerified: boolean | undefined;
  verifyBusy: boolean;
  onResendVerification: () => void;
  hasPasswordProvider: boolean;
  passwordResetBusy: boolean;
  onSendPasswordReset: () => void;
  linkedProviderIds: string[];
  createdDate: string | null;
  securityMessage: AccountStatusMessage | null;
}

export function AccountDetailsSection({
  displayName,
  savedDisplayName,
  displayNameDraft,
  onDisplayNameDraftChange,
  onSaveDisplayName,
  profileBusy,
  profileMessage,
  email,
  emailVerified,
  verifyBusy,
  onResendVerification,
  hasPasswordProvider,
  passwordResetBusy,
  onSendPasswordReset,
  linkedProviderIds,
  createdDate,
  securityMessage,
}: AccountDetailsSectionProps): ReactElement {
  const displayNameInputId = useId();
  const displayNameHintId = useId();

  return (
    <section
      aria-labelledby="account-details-heading"
      className="ground-white border border-border bg-card p-4 sm:p-6"
    >
      <h2
        id="account-details-heading"
        className="font-display text-lg font-extrabold text-foreground"
      >
        Account details
      </h2>
      <dl className="mt-4 divide-y divide-border text-sm">
        <div className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
          <dt className="font-medium text-muted-foreground">Display name</dt>
          <dd className="flex flex-col gap-2 sm:items-end">
            <span className="font-semibold text-foreground">
              {savedDisplayName ?? displayName ?? 'Not set'}
            </span>
            <form
              onSubmit={onSaveDisplayName}
              className="flex flex-wrap items-center gap-2"
              noValidate
            >
              <label htmlFor={displayNameInputId} className="sr-only">
                Edit display name
              </label>
              <input
                id={displayNameInputId}
                type="text"
                value={displayNameDraft}
                onChange={(event) => onDisplayNameDraftChange(event.target.value)}
                placeholder="Your display name"
                maxLength={60}
                aria-describedby={displayNameHintId}
                className={cn(fieldStyles(), 'w-48 sm:w-56')}
              />
              <button
                type="submit"
                disabled={profileBusy}
                className={buttonStyles({ variant: 'outline', size: 'sm' })}
              >
                {profileBusy ? 'Saving…' : 'Save name'}
              </button>
            </form>
            <p id={displayNameHintId} className="text-xs text-muted-foreground">
              Also changes your name in every tipping comp you are in.
            </p>
            {profileMessage ? (
              <p
                role={profileMessage.tone === 'error' ? 'alert' : 'status'}
                className={cn(
                  'text-xs font-medium',
                  profileMessage.tone === 'error'
                    ? 'text-destructive-text'
                    : 'text-muted-foreground'
                )}
              >
                {profileMessage.text}
              </p>
            ) : null}
          </dd>
        </div>
        <div className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
          <dt className="font-medium text-muted-foreground">Email</dt>
          <dd className="flex flex-wrap items-center gap-2 font-semibold text-foreground">
            <span>{email || 'Not set'}</span>
            {email ? (
              <span className={badgeStyles({ tone: emailVerified ? 'brand' : 'neutral' })}>
                {emailVerified ? 'Verified' : 'Unverified'}
              </span>
            ) : null}
            {email && !emailVerified ? (
              <button
                type="button"
                onClick={onResendVerification}
                disabled={verifyBusy}
                className={buttonStyles({ variant: 'outline', size: 'sm' })}
              >
                {verifyBusy ? 'Sending…' : 'Resend verification'}
              </button>
            ) : null}
          </dd>
        </div>
        {hasPasswordProvider && email ? (
          <div className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
            <dt className="font-medium text-muted-foreground">Password</dt>
            <dd className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onSendPasswordReset}
                disabled={passwordResetBusy}
                className={buttonStyles({ variant: 'outline', size: 'sm' })}
              >
                {passwordResetBusy ? 'Sending reset link…' : 'Send password reset email'}
              </button>
            </dd>
          </div>
        ) : null}
        <div className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
          <dt className="font-medium text-muted-foreground">Linked sign-in methods</dt>
          <dd className="flex flex-wrap gap-2">
            {linkedProviderIds.length > 0 ? (
              linkedProviderIds.map((providerId) => (
                <span key={providerId} className={badgeStyles({ tone: 'neutral', caps: false })}>
                  {formatProviderName(providerId)}
                </span>
              ))
            ) : (
              <span className="text-muted-foreground">Local development account</span>
            )}
          </dd>
        </div>
        {createdDate ? (
          <div className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
            <dt className="font-medium text-muted-foreground">Member since</dt>
            <dd className="font-semibold text-foreground">{createdDate}</dd>
          </div>
        ) : null}
      </dl>
      {securityMessage ? (
        <div
          role={securityMessage.tone === 'error' ? 'alert' : 'status'}
          className={cn(
            'mt-4 p-3 text-sm font-medium',
            alertStyles({ tone: securityMessage.tone })
          )}
        >
          {securityMessage.text}
        </div>
      ) : null}
    </section>
  );
}
