'use client';

import { useCallback, useEffect, useState } from 'react';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import type { League, LeagueMember } from '@/types/leagues';
import {
  DEFAULT_SOCIAL_NOTIFICATION_PREFERENCES,
  type SocialNotificationPreferences,
} from '@/types/social';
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
}) {
  const form = useTeamSettings({ league, currentUserId, currentMember, onMemberChange });
  const { teamSettingsMessage } = form;
  const [socialPreferences, setSocialPreferences] = useState<SocialNotificationPreferences>(() => ({
    ...DEFAULT_SOCIAL_NOTIFICATION_PREFERENCES,
    ...(currentMember?.notificationSettings?.social ?? {}),
  }));
  const [socialPrefsLoadedKey, setSocialPrefsLoadedKey] = useState(0);

  useEffect(() => {
    if (!currentMember || !currentUserId) return;
    let cancelled = false;
    void authenticatedFetch(
      `/api/leagues/${encodeURIComponent(league.id)}/social/summary`,
      {},
      currentUserId
    )
      .then(async (response) => {
        if (!response.ok) return null;
        return (await response.json()) as {
          data?: { preferences?: SocialNotificationPreferences };
        };
      })
      .then((body) => {
        if (cancelled || !body?.data?.preferences) return;
        setSocialPreferences(body.data.preferences);
        setSocialPrefsLoadedKey((key) => key + 1);
      })
      .catch(() => {
        // Keep initial member preferences if summary is unavailable.
      });
    return () => {
      cancelled = true;
    };
  }, [currentMember, currentUserId, league.id]);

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
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || 'Could not save social notification preferences.');
      }
      setSocialPreferences(preferences);
      window.dispatchEvent(
        new CustomEvent('statly:social-read', { detail: { leagueId: league.id } })
      );
    },
    [currentUserId, league.id]
  );

  if (!currentMember) {
    return (
      <div className="rounded-lg border border-border bg-card p-5 text-sm text-muted-foreground">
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
          className={`rounded-lg border px-4 py-3 text-sm ${
            teamSettingsMessage.type === 'success'
              ? 'border-border bg-muted text-foreground'
              : 'border-destructive-text/30 bg-destructive-soft text-destructive-text'
          }`}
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
    </div>
  );
}
