'use client';

import type { League, LeagueMember } from '@/types/leagues';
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
        <h2 className="text-xl font-semibold text-foreground">Team Settings</h2>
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
    </div>
  );
}
