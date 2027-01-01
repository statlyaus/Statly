'use client';

import { useCallback, useEffect, useState } from 'react';
import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import { alertStyles, buttonStyles } from '@/components/ui/controlStyles';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import { readRefusal } from '@/lib/readRefusal';
import { cn } from '@/lib/utils';
import type { League, LeagueMember } from '@/types/leagues';
import {
  DEFAULT_SOCIAL_NOTIFICATION_PREFERENCES,
  type SocialNotificationPreferences,
} from '@/types/social';
import SocialPreferencesPanel from '../social/SocialPreferencesPanel';
import { TeamDetailsSection } from './TeamDetailsSection';
import { SettingsSectionNav } from './SettingsSectionNav';
import { TeamIdentitySection } from './TeamIdentitySection';
import { useReportUnsaved, type UnsavedChange } from './useReportUnsaved';
import { useSettingsSection, type SettingsSectionLink } from './useSettingsSection';
import { useTeamSettings } from './useTeamSettings';

const SECTIONS: readonly SettingsSectionLink[] = [
  { id: 'team-details', label: 'Team details' },
  { id: 'team-identity', label: 'Team identity' },
  { id: 'social-notifications', label: 'Social notifications' },
];

export function TeamSettingsPanel({
  league,
  currentUserId,
  currentMember,
  onMemberChange,
  onUnsavedChange,
}: {
  league: League;
  currentUserId?: string;
  currentMember?: LeagueMember;
  onMemberChange?: (member: LeagueMember) => void;
  onUnsavedChange?: UnsavedChange;
}): React.JSX.Element {
  const form = useTeamSettings({ league, currentUserId, currentMember, onMemberChange });
  const { teamSettingsMessage } = form;
  const { current, onSelect, sectionClass } = useSettingsSection(SECTIONS);
  const [socialPreferences, setSocialPreferences] = useState<SocialNotificationPreferences>(() => ({
    ...DEFAULT_SOCIAL_NOTIFICATION_PREFERENCES,
    ...(currentMember?.notificationSettings?.social ?? {}),
  }));
  const [socialPrefsLoadedKey, setSocialPrefsLoadedKey] = useState(0);
  const [leavingLeague, setLeavingLeague] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const isOwner = Boolean(currentUserId && league.ownerId === currentUserId);
  const [socialUnsaved, setSocialUnsaved] = useState(false);
  useReportUnsaved(
    form.hasUnsavedTeamSettings || form.hasUnsavedTeamSymbol || socialUnsaved,
    onUnsavedChange
  );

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
      if (!response.ok) {
        const { message } = readRefusal(
          await response.json().catch(() => null),
          response.status,
          'Could not leave this league right now.'
        );
        setLeaveError(message);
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
    <div className="flex flex-col gap-6 max-md:gap-4">
      <div>
        <h2 className="heading-section text-foreground">Team settings</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage your team name, identity, and league notifications.
        </p>
        {/* A wide screen has room for every section, so only phones choose between them. */}
        <SettingsSectionNav
          label="Team settings sections"
          sections={SECTIONS}
          current={current}
          onSelect={onSelect}
          className="mt-2 md:hidden"
        />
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

      <div id="team-details" className={sectionClass('team-details')}>
        <TeamDetailsSection form={form} currentMember={currentMember} />
      </div>

      <div id="team-identity" className={sectionClass('team-identity')}>
        <TeamIdentitySection form={form} league={league} teamName={currentMember.teamName} />
      </div>

      <div
        id="social-notifications"
        className={cn('border border-border bg-card', sectionClass('social-notifications'))}
      >
        <SocialPreferencesPanel
          key={socialPrefsLoadedKey}
          preferences={socialPreferences}
          onSave={handleSaveSocialPreferences}
          onUnsavedChange={setSocialUnsaved}
        />
      </div>

      {currentUserId && !isOwner ? (
        <section
          aria-labelledby="leave-league-heading"
          className={cn(
            'border bg-card p-5 max-md:p-4',
            league.memberRemovalOpen === false ? 'border-border' : 'border-destructive-text/30',
            sectionClass('team-details')
          )}
        >
          <h3 id="leave-league-heading" className="heading-card text-foreground">
            Leave league
          </h3>
          {league.memberRemovalOpen === false ? (
            <p className="mt-1 text-sm text-muted-foreground">
              You can’t leave once the draft has started or the fixtures are published.
            </p>
          ) : (
            <>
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
                className={buttonStyles({
                  variant: 'danger',
                  size: 'sm',
                  className: 'mt-4',
                })}
              >
                {leavingLeague ? 'Leaving…' : 'Leave league'}
              </button>
            </>
          )}
        </section>
      ) : null}

      {confirmDialog}
    </div>
  );
}
