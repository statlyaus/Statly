'use client';

import { useCallback, useEffect, useState } from 'react';
import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import { alertStyles, buttonStyles } from '@/components/ui/controlStyles';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import type { League, LeagueMember } from '@/types/leagues';
import {
  DEFAULT_SOCIAL_NOTIFICATION_PREFERENCES,
  type SocialNotificationPreferences,
} from '@/types/social';
import { readRefusal } from '../bloodsucker/bloodsuckerDisplay';
import SocialPreferencesPanel from '../social/SocialPreferencesPanel';
import { TeamDetailsSection } from './TeamDetailsSection';
import { TeamIdentitySection } from './TeamIdentitySection';
import { useTeamSettings } from './useTeamSettings';

export function TeamSettingsPanel({
  league,
  currentUserId,
  currentMember,
  onMemberChange,
}: {
  league: League;
  currentUserId?: string;
  currentMember?: LeagueMember;
  onMemberChange?: (member: LeagueMember) => void;
}): React.JSX.Element {
  const form = useTeamSettings({ league, currentUserId, currentMember, onMemberChange });
  const { teamSettingsMessage } = form;
  const [socialPreferences, setSocialPreferences] = useState<SocialNotificationPreferences>(() => ({
    ...DEFAULT_SOCIAL_NOTIFICATION_PREFERENCES,
    ...(currentMember?.notificationSettings?.social ?? {}),
  }));
  const [socialPrefsLoadedKey, setSocialPrefsLoadedKey] = useState(0);
  const [leavingLeague, setLeavingLeague] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const isOwner = Boolean(currentUserId && league.ownerId === currentUserId);

  useEffect(() => {
    setSocialPreferences({
      ...DEFAULT_SOCIAL_NOTIFICATION_PREFERENCES,
      ...(currentMember?.notificationSettings?.social ?? {}),
    });
    setSocialPrefsLoadedKey((key) => key + 1);
  }, [currentMember?.notificationSettings?.social]);

  const handleSaveSocialPreferences = useCallback(
    async (preferences: SocialNotificationPreferences) => {
      const response = await authenticatedFetch(
        `/api/leagues/${encodeURIComponent(league.id)}/social/preferences`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(preferences),
        },
        currentUserId
      );
      if (!response.ok) {
        // Chat routes answer { error: { message, code } }, which as text reads "[object Object]".
        const { message } = readRefusal(
          await response.json().catch(() => null),
          response.status,
          'Could not save social notification preferences.'
        );
        throw new Error(message);
      }
      setSocialPreferences(preferences);
      window.dispatchEvent(
        new CustomEvent('statly:social-read', { detail: { leagueId: league.id } })
      );
    },
    [currentUserId, league.id]
  );

  const handleLeaveLeague = useCallback(async () => {
    if (!currentUserId || isOwner) return;
    const confirmed = await confirm({
      title: `Leave ${league.name}?`,
      description:
        'You will be removed from this league and lose access to its chat, draft, and roster. Leaving is only allowed before the draft or season starts.',
      confirmLabel: 'Leave league',
      tone: 'danger',
    });
    if (!confirmed) return;

    setLeavingLeague(true);
    setLeaveError(null);
    try {
      const response = await authenticatedFetch(
        `/api/leagues/${encodeURIComponent(league.id)}/members`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'removeMember',
            targetUserId: currentUserId,
          }),
        },
        currentUserId
      );
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setLeaveError(body?.error || 'Could not leave this league right now.');
        return;
      }
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- Leaving a league intentionally reloads to clear mounted league providers.
      window.location.assign('/dashboard');
    } catch {
      setLeaveError('Could not leave this league right now. Please try again.');
    } finally {
      setLeavingLeague(false);
    }
  }, [confirm, currentUserId, isOwner, league.id, league.name]);

  if (!currentMember) {
    return (
      <div className="border border-border bg-card p-5 text-sm text-muted-foreground">
        Join this league to manage team settings.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-xl font-semibold text-foreground">Team settings</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage your team name, identity, and league notifications.
        </p>
      </div>

      {teamSettingsMessage && (
        <div
          role="status"
          className={alertStyles({
            tone: teamSettingsMessage.type === 'success' ? 'success' : 'error',
            className: 'px-4 py-3 text-sm',
          })}
        >
          {teamSettingsMessage.text}
        </div>
      )}

      <TeamDetailsSection form={form} currentMember={currentMember} />

      <TeamIdentitySection form={form} league={league} />

      <div className="border border-border bg-card">
        <SocialPreferencesPanel
          key={socialPrefsLoadedKey}
          preferences={socialPreferences}
          onSave={handleSaveSocialPreferences}
        />
      </div>

      {currentUserId && !isOwner ? (
        <section
          aria-labelledby="leave-league-heading"
          className="border border-destructive-text/30 bg-card p-5"
        >
          <h3 id="leave-league-heading" className="text-base font-semibold text-foreground">
            Leave league
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Leave this league before the draft starts or fixtures are published.
          </p>
          {leaveError ? (
            <p role="alert" className="mt-3 text-sm font-medium text-destructive-text">
              {leaveError}
            </p>
          ) : null}
          <button
            type="button"
            disabled={leavingLeague}
            onClick={() => void handleLeaveLeague()}
            className={buttonStyles({ variant: 'danger', size: 'sm', className: 'mt-4' })}
          >
            {leavingLeague ? 'Leaving…' : 'Leave league'}
          </button>
        </section>
      ) : null}

      {confirmDialog}
    </div>
  );
}
