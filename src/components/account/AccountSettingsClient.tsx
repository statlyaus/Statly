'use client';

import { useCallback, useEffect, useId, useState, type ReactElement } from 'react';
import {
  linkWithPopup,
  multiFactor,
  OAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  TotpMultiFactorGenerator,
  updateProfile,
  type MultiFactorInfo,
  type TotpSecret,
} from 'firebase/auth';
import { useAuth } from '@/contexts/AuthContext';
import { auth } from '@/lib/firebase/clientAuth';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import {
  alertStyles,
  badgeStyles,
  buttonStyles,
  fieldLabelStyles,
  fieldStyles,
} from '@/components/ui/controlStyles';
import { Spinner } from '@/components/ui/Spinner';
import { cn } from '@/lib/utils';
import {
  appleLinkErrorMessage,
  formatAccountDate,
  formatProviderName,
  totpErrorMessage,
} from './accountHelpers';

interface PendingTotpSetup {
  secret: TotpSecret;
  secretKey: string;
  qrCodeUrl: string;
}

export default function AccountSettingsClient(): ReactElement {
  const { user, loading, logout } = useAuth();
  const { confirm, requestText, dialog } = useConfirmDialog();
  const totpInputId = useId();
  const displayNameInputId = useId();

  const [displayNameDraft, setDisplayNameDraft] = useState('');
  const [savedDisplayName, setSavedDisplayName] = useState<string | null>(null);
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileMessage, setProfileMessage] = useState<{
    tone: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [passwordResetBusy, setPasswordResetBusy] = useState(false);
  const [securityMessage, setSecurityMessage] = useState<{
    tone: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  const [linkedProviderIds, setLinkedProviderIds] = useState<string[]>([]);
  const [appleBusy, setAppleBusy] = useState(false);
  const [appleMessage, setAppleMessage] = useState<{
    tone: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);

  const [enrolledFactors, setEnrolledFactors] = useState<MultiFactorInfo[]>([]);
  const [mfaUnavailableReason, setMfaUnavailableReason] = useState<string | null>(null);
  const [pendingTotp, setPendingTotp] = useState<PendingTotpSetup | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [totpBusy, setTotpBusy] = useState(false);
  const [totpMessage, setTotpMessage] = useState<{
    tone: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);

  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const refreshFirebaseAccountState = useCallback(() => {
    const currentUser = auth?.currentUser ?? null;
    const providerIds = currentUser?.providerData?.length
      ? currentUser.providerData.map((entry) => entry.providerId)
      : (user?.providerData?.map((entry) => entry.providerId) ?? []);
    setLinkedProviderIds(Array.from(new Set(providerIds)));

    if (!currentUser) {
      setEnrolledFactors([]);
      setMfaUnavailableReason(
        'Two-factor authentication is unavailable in local development mode.'
      );
      return;
    }

    try {
      const mfaUser = multiFactor(currentUser);
      setEnrolledFactors([...mfaUser.enrolledFactors]);
      setMfaUnavailableReason(null);
    } catch {
      setEnrolledFactors([]);
      setMfaUnavailableReason(
        'Authenticator app two-factor sign-in is not available on this Firebase session.'
      );
    }
  }, [user]);

  useEffect(() => {
    refreshFirebaseAccountState();
  }, [refreshFirebaseAccountState]);

  useEffect(() => {
    const initial = user?.displayName ?? '';
    setDisplayNameDraft((current) => (current ? current : initial));
  }, [user?.displayName]);

  const hasPasswordProvider = linkedProviderIds.includes('password');

  const handleSaveDisplayName = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = displayNameDraft.trim();
    if (trimmed.length < 2 || trimmed.length > 60) {
      setProfileMessage({
        tone: 'error',
        text: 'Display name must be between 2 and 60 characters.',
      });
      return;
    }

    setProfileBusy(true);
    setProfileMessage(null);
    try {
      const response = await authenticatedFetch(
        '/api/account',
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ displayName: trimmed }),
        },
        user?.uid
      );
      const body = (await response.json().catch(() => null)) as {
        displayName?: string;
        error?: string;
      } | null;
      if (!response.ok) {
        setProfileMessage({
          tone: 'error',
          text: body?.error || 'Display name could not be updated. Try again.',
        });
        return;
      }

      const nextName = body?.displayName ?? trimmed;
      if (auth?.currentUser) {
        await updateProfile(auth.currentUser, { displayName: nextName }).catch(() => undefined);
      }
      setSavedDisplayName(nextName);
      setDisplayNameDraft(nextName);
      setProfileMessage({ tone: 'success', text: 'Display name updated.' });
    } catch {
      setProfileMessage({
        tone: 'error',
        text: 'Display name could not be updated. Check your connection and try again.',
      });
    } finally {
      setProfileBusy(false);
    }
  };

  const handleResendVerification = async () => {
    setSecurityMessage(null);
    const currentUser = auth?.currentUser;
    if (!currentUser) {
      setSecurityMessage({
        tone: 'info',
        text: 'Email verification is unavailable in local development mode.',
      });
      return;
    }
    setVerifyBusy(true);
    try {
      await sendEmailVerification(currentUser);
      setSecurityMessage({
        tone: 'success',
        text: `Verification email sent to ${currentUser.email ?? user?.email ?? 'your email'}.`,
      });
    } catch {
      setSecurityMessage({
        tone: 'error',
        text: 'Could not send a verification email right now. Try again shortly.',
      });
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleSendPasswordReset = async () => {
    setSecurityMessage(null);
    const email = auth?.currentUser?.email ?? user?.email;
    if (!auth || !email) {
      setSecurityMessage({
        tone: 'info',
        text: 'Password reset emails are unavailable in local development mode.',
      });
      return;
    }
    setPasswordResetBusy(true);
    try {
      await sendPasswordResetEmail(auth, email);
      setSecurityMessage({
        tone: 'success',
        text: `Password reset link sent to ${email}.`,
      });
    } catch {
      setSecurityMessage({
        tone: 'error',
        text: 'Could not send a password reset email right now. Try again shortly.',
      });
    } finally {
      setPasswordResetBusy(false);
    }
  };

  const isAppleLinked = linkedProviderIds.some((providerId) => providerId === 'apple.com');
  const totpFactors = enrolledFactors.filter(
    (factor) => factor.factorId === TotpMultiFactorGenerator.FACTOR_ID
  );

  const handleLinkApple = async () => {
    setAppleMessage(null);
    const currentUser = auth?.currentUser;
    if (!currentUser) {
      setAppleMessage({
        tone: 'info',
        text: 'Sign in with Apple linking is unavailable in local development mode.',
      });
      return;
    }

    setAppleBusy(true);
    try {
      const provider = new OAuthProvider('apple.com');
      provider.addScope('email');
      provider.addScope('name');
      await linkWithPopup(currentUser, provider);
      refreshFirebaseAccountState();
      setAppleMessage({
        tone: 'success',
        text: 'Sign in with Apple linked to your account.',
      });
    } catch (err: unknown) {
      const message = appleLinkErrorMessage(err);
      if (message) {
        setAppleMessage({ tone: 'error', text: message });
      }
    } finally {
      setAppleBusy(false);
    }
  };

  const handleStartTotpSetup = async () => {
    setTotpMessage(null);
    setCopiedSecret(false);
    const currentUser = auth?.currentUser;
    if (!currentUser) {
      setTotpMessage({
        tone: 'info',
        text: 'Two-factor authentication is unavailable in local development mode.',
      });
      return;
    }

    setTotpBusy(true);
    try {
      const session = await multiFactor(currentUser).getSession();
      const secret = await TotpMultiFactorGenerator.generateSecret(session);
      const accountName = currentUser.email || user?.email || 'Statly account';
      const qrCodeUrl = secret.generateQrCodeUrl(accountName, 'Statly');
      setPendingTotp({
        secret,
        secretKey: secret.secretKey,
        qrCodeUrl,
      });
      setTotpCode('');
    } catch (err: unknown) {
      setTotpMessage({ tone: 'error', text: totpErrorMessage(err, 'start') });
    } finally {
      setTotpBusy(false);
    }
  };

  const handleEnrollTotp = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!pendingTotp || !auth?.currentUser) return;
    const digits = totpCode.replace(/\D/g, '');
    if (digits.length !== 6) {
      setTotpMessage({
        tone: 'error',
        text: 'Enter the 6-digit code from your authenticator app.',
      });
      return;
    }

    setTotpMessage(null);
    setTotpBusy(true);
    try {
      const assertion = TotpMultiFactorGenerator.assertionForEnrollment(pendingTotp.secret, digits);
      await multiFactor(auth.currentUser).enroll(assertion, 'Authenticator app');
      setPendingTotp(null);
      setTotpCode('');
      refreshFirebaseAccountState();
      setTotpMessage({
        tone: 'success',
        text: 'Two-factor authentication turned on.',
      });
    } catch (err: unknown) {
      setTotpMessage({ tone: 'error', text: totpErrorMessage(err, 'enroll') });
    } finally {
      setTotpBusy(false);
    }
  };

  const handleRemoveTotp = async (factor: MultiFactorInfo) => {
    const currentUser = auth?.currentUser;
    if (!currentUser) return;
    const confirmed = await confirm({
      title: 'Remove authenticator app?',
      description:
        'Signing in will no longer require a 6-digit code from this authenticator app. You can turn it back on at any time.',
      confirmLabel: 'Remove authenticator',
      tone: 'danger',
    });
    if (!confirmed) return;

    setTotpMessage(null);
    setTotpBusy(true);
    try {
      await multiFactor(currentUser).unenroll(factor);
      refreshFirebaseAccountState();
      setTotpMessage({
        tone: 'success',
        text: 'Authenticator app removed from your account.',
      });
    } catch (err: unknown) {
      setTotpMessage({ tone: 'error', text: totpErrorMessage(err, 'unenroll') });
    } finally {
      setTotpBusy(false);
    }
  };

  const handleCopySecret = async () => {
    if (!pendingTotp?.secretKey) return;
    try {
      await navigator.clipboard.writeText(pendingTotp.secretKey);
      setCopiedSecret(true);
    } catch {
      setCopiedSecret(false);
    }
  };

  const handleDeleteAccount = async () => {
    setDeleteError(null);
    const confirmationText = await requestText({
      title: 'Delete your Statly account?',
      description:
        'Your account and sign-in access will be permanently removed. Any league memberships will be anonymised so league history stays intact. This cannot be undone.',
      inputLabel: 'Type DELETE to confirm',
      confirmLabel: 'Delete account',
      tone: 'danger',
      required: true,
    });

    if (confirmationText === null) return;
    if (confirmationText.trim() !== 'DELETE') {
      setDeleteError('Type DELETE in capitals to confirm account deletion.');
      return;
    }

    setDeleteBusy(true);
    try {
      const response = await authenticatedFetch('/api/account', { method: 'DELETE' }, user?.uid);
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        setDeleteError(body?.error || 'Account could not be deleted. Try again.');
        return;
      }

      await logout().catch(() => undefined);
      window.location.assign('/');
    } catch {
      setDeleteError('Account could not be deleted. Check your connection and try again.');
    } finally {
      setDeleteBusy(false);
    }
  };

  if (loading && !user) {
    return (
      <div className="mx-auto flex max-w-3xl items-center justify-center px-4 py-16">
        <Spinner label="Loading account settings" />
      </div>
    );
  }

  const createdDate = formatAccountDate(user?.metadata?.creationTime);
  const cleanTotpDigits = totpCode.replace(/\D/g, '');

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
      {dialog}

      <header>
        <h1 className="font-display text-3xl font-black tracking-tight text-foreground">Account</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Manage your sign-in methods, two-factor authentication and account data.
        </p>
      </header>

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
                {savedDisplayName ?? user?.displayName ?? 'Not set'}
              </span>
              <form
                onSubmit={(event) => void handleSaveDisplayName(event)}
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
                  onChange={(event) => setDisplayNameDraft(event.target.value)}
                  placeholder="Your display name"
                  maxLength={60}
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
              <span>{user?.email || 'Not set'}</span>
              {user?.email ? (
                <span className={badgeStyles({ tone: user.emailVerified ? 'brand' : 'neutral' })}>
                  {user.emailVerified ? 'Verified' : 'Unverified'}
                </span>
              ) : null}
              {user?.email && !user.emailVerified ? (
                <button
                  type="button"
                  onClick={() => void handleResendVerification()}
                  disabled={verifyBusy}
                  className={buttonStyles({ variant: 'outline', size: 'sm' })}
                >
                  {verifyBusy ? 'Sending…' : 'Resend verification'}
                </button>
              ) : null}
            </dd>
          </div>
          {hasPasswordProvider && user?.email ? (
            <div className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
              <dt className="font-medium text-muted-foreground">Password</dt>
              <dd className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleSendPasswordReset()}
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
              onClick={() => void handleLinkApple()}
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
          Protect your account with a 6-digit code from an authenticator app such as Apple
          Passwords, 1Password or Google Authenticator. No SMS required.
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
                    onClick={() => void handleRemoveTotp(factor)}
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
          <form onSubmit={(e) => void handleEnrollTotp(e)} className="mt-4 space-y-4" noValidate>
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
                  onClick={() => void handleCopySecret()}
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
                    setTotpCode(event.target.value.replace(/\D/g, '').slice(0, 6))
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
                onClick={() => {
                  setPendingTotp(null);
                  setTotpCode('');
                  setTotpMessage(null);
                }}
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
              onClick={() => void handleStartTotpSetup()}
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
            onClick={() => void handleDeleteAccount()}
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
    </div>
  );
}
