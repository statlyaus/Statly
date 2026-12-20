'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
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

import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useAuth } from '@/contexts/AuthContext';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import { auth } from '@/lib/firebase/clientAuth';
import { appleLinkErrorMessage, formatAccountDate, totpErrorMessage } from './accountHelpers';

export interface AccountStatusMessage {
  tone: 'success' | 'error' | 'info';
  text: string;
}

export interface PendingTotpSetup {
  secret: TotpSecret;
  secretKey: string;
  qrCodeUrl: string;
}

export function useAccountSettings() {
  const { user, loading, logout } = useAuth();
  const { confirm, requestText, dialog } = useConfirmDialog();

  const [displayNameDraft, setDisplayNameDraft] = useState('');
  const [savedDisplayName, setSavedDisplayName] = useState<string | null>(null);
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileMessage, setProfileMessage] = useState<AccountStatusMessage | null>(null);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [passwordResetBusy, setPasswordResetBusy] = useState(false);
  const [securityMessage, setSecurityMessage] = useState<AccountStatusMessage | null>(null);

  const [linkedProviderIds, setLinkedProviderIds] = useState<string[]>([]);
  const [appleBusy, setAppleBusy] = useState(false);
  const [appleMessage, setAppleMessage] = useState<AccountStatusMessage | null>(null);

  const [enrolledFactors, setEnrolledFactors] = useState<MultiFactorInfo[]>([]);
  const [mfaUnavailableReason, setMfaUnavailableReason] = useState<string | null>(null);
  const [pendingTotp, setPendingTotp] = useState<PendingTotpSetup | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [totpBusy, setTotpBusy] = useState(false);
  const [totpMessage, setTotpMessage] = useState<AccountStatusMessage | null>(null);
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
  const isAppleLinked = linkedProviderIds.some((providerId) => providerId === 'apple.com');
  const totpFactors = enrolledFactors.filter(
    (factor) => factor.factorId === TotpMultiFactorGenerator.FACTOR_ID
  );
  const createdDate = formatAccountDate(user?.metadata?.creationTime);

  const handleSaveDisplayName = async (event: FormEvent<HTMLFormElement>) => {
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

  const handleEnrollTotp = async (event: FormEvent<HTMLFormElement>) => {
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

  const handleCancelTotpSetup = () => {
    setPendingTotp(null);
    setTotpCode('');
    setTotpMessage(null);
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
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- A full load leaves the deleted account's page and drops client/router-cached session state.
      window.location.assign('/');
    } catch {
      setDeleteError('Account could not be deleted. Check your connection and try again.');
    } finally {
      setDeleteBusy(false);
    }
  };

  return {
    user,
    loading,
    dialog,
    createdDate,
    displayNameDraft,
    setDisplayNameDraft,
    savedDisplayName,
    profileBusy,
    profileMessage,
    handleSaveDisplayName,
    verifyBusy,
    passwordResetBusy,
    securityMessage,
    hasPasswordProvider,
    linkedProviderIds,
    handleResendVerification,
    handleSendPasswordReset,
    isAppleLinked,
    appleBusy,
    appleMessage,
    handleLinkApple,
    totpFactors,
    mfaUnavailableReason,
    pendingTotp,
    totpCode,
    setTotpCode,
    totpBusy,
    totpMessage,
    copiedSecret,
    handleStartTotpSetup,
    handleEnrollTotp,
    handleRemoveTotp,
    handleCopySecret,
    handleCancelTotpSetup,
    deleteBusy,
    deleteError,
    handleDeleteAccount,
  };
}
