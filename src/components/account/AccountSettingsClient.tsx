'use client';

import type { ReactElement } from 'react';

import { Spinner } from '@/components/ui/Spinner';
import { AccountBlockedCoachesSection } from './AccountBlockedCoachesSection';
import { AccountDetailsSection } from './AccountDetailsSection';
import {
  AccountAppleSection,
  AccountDeleteSection,
  AccountTotpSection,
} from './AccountSecuritySections';
import { useAccountSettings } from './useAccountSettings';

export default function AccountSettingsClient(): ReactElement {
  const settings = useAccountSettings();

  if (settings.loading && !settings.user) {
    return (
      <div className="mx-auto flex max-w-3xl items-center justify-center px-4 py-16">
        <Spinner label="Loading account settings" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
      {settings.dialog}

      <header>
        <h1 className="heading-page text-foreground">Account</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Manage your sign-in methods, two-factor authentication and account data.
        </p>
      </header>

      <AccountDetailsSection
        displayName={settings.user?.displayName}
        savedDisplayName={settings.savedDisplayName}
        displayNameDraft={settings.displayNameDraft}
        onDisplayNameDraftChange={settings.setDisplayNameDraft}
        onSaveDisplayName={(event) => void settings.handleSaveDisplayName(event)}
        profileBusy={settings.profileBusy}
        profileMessage={settings.profileMessage}
        email={settings.user?.email}
        emailVerified={settings.user?.emailVerified}
        verifyBusy={settings.verifyBusy}
        onResendVerification={() => void settings.handleResendVerification()}
        hasPasswordProvider={settings.hasPasswordProvider}
        passwordResetBusy={settings.passwordResetBusy}
        onSendPasswordReset={() => void settings.handleSendPasswordReset()}
        linkedProviderIds={settings.linkedProviderIds}
        createdDate={settings.createdDate}
        securityMessage={settings.securityMessage}
      />

      <AccountAppleSection
        isAppleLinked={settings.isAppleLinked}
        appleBusy={settings.appleBusy}
        appleMessage={settings.appleMessage}
        onLinkApple={() => void settings.handleLinkApple()}
      />

      <AccountTotpSection
        totpFactors={settings.totpFactors}
        mfaUnavailableReason={settings.mfaUnavailableReason}
        pendingTotp={settings.pendingTotp}
        totpCode={settings.totpCode}
        onTotpCodeChange={settings.setTotpCode}
        totpBusy={settings.totpBusy}
        totpMessage={settings.totpMessage}
        copiedSecret={settings.copiedSecret}
        onStartTotpSetup={() => void settings.handleStartTotpSetup()}
        onEnrollTotp={(event) => void settings.handleEnrollTotp(event)}
        onRemoveTotp={(factor) => void settings.handleRemoveTotp(factor)}
        onCopySecret={() => void settings.handleCopySecret()}
        onCancelTotpSetup={settings.handleCancelTotpSetup}
      />

      <AccountBlockedCoachesSection />

      <AccountDeleteSection
        deleteBusy={settings.deleteBusy}
        deleteError={settings.deleteError}
        onDeleteAccount={() => void settings.handleDeleteAccount()}
      />
    </div>
  );
}
