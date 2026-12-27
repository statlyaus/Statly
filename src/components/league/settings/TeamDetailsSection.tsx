import { useId } from 'react';
import type { LeagueMember } from '@/types/leagues';
import { buttonStyles, fieldStyles, focusOutline } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import type { TeamNotificationToggleKey } from './teamSettingsModel';
import { TeamSymbolWell } from './TeamSymbolWell';
import type { TeamSettingsForm } from './useTeamSettings';

const NOTIFICATION_TOGGLES: ReadonlyArray<{
  key: TeamNotificationToggleKey;
  label: string;
  channel: string;
}> = [
  { key: 'tradePush', label: 'Trade offers', channel: 'In-app alert' },
  { key: 'waiverPush', label: 'Waiver updates', channel: 'In-app alert' },
  { key: 'draftReminder', label: 'Draft reminders', channel: 'Email and app' },
  { key: 'lineupReminder', label: 'Lineup reminders', channel: 'Email and app' },
  { key: 'emailNotifications', label: 'League emails', channel: 'Email' },
];

/** Team name and notification toggles, with the team symbol preview beside them. */
export function TeamDetailsSection({
  form,
  currentMember,
}: {
  form: TeamSettingsForm;
  currentMember: LeagueMember;
}) {
  const titleId = useId();
  const notificationsHintId = useId();
  const {
    teamName,
    setTeamName,
    notificationSettings,
    updateNotificationSetting,
    isSavingTeamSettings,
    saveTeamSettings,
  } = form;

  return (
    <section className="border border-border bg-card p-5 max-md:p-4" aria-labelledby={titleId}>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(280px,360px)] lg:items-start">
        <div>
          <h3 id={titleId} className="heading-card text-foreground">
            Team details
          </h3>
          <div className="mt-4 grid gap-4">
            <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
              Team name
              <input
                type="text"
                autoComplete="off"
                autoCorrect="off"
                value={teamName}
                onChange={(event) => setTeamName(event.target.value)}
                className={fieldStyles()}
              />
            </label>
            <fieldset aria-describedby={notificationsHintId} className="grid gap-3">
              <legend className="text-sm font-medium text-foreground">League notifications</legend>
              <p id={notificationsHintId} className="text-xs text-muted-foreground">
                These apply to this league only. Lineup reminders come only when your team needs a
                change. Emails go to your account&apos;s address once you&apos;ve verified it.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                {NOTIFICATION_TOGGLES.map(({ key, label, channel }) => {
                  const channelId = `${notificationsHintId}-${key}`;
                  return (
                    <div
                      key={key}
                      className="flex min-h-11 items-center justify-between gap-3 border border-border bg-muted px-3 py-2"
                    >
                      <label className="flex min-h-7 flex-1 cursor-pointer max-md:-my-2 max-md:min-h-11 items-center gap-3 text-sm font-medium text-foreground">
                        <input
                          type="checkbox"
                          checked={notificationSettings[key]}
                          aria-describedby={channelId}
                          onChange={(event) => updateNotificationSetting(key, event.target.checked)}
                          className={cn(
                            'size-4 shrink-0 border-input accent-primary',
                            focusOutline
                          )}
                        />
                        <span>{label}</span>
                      </label>
                      <span id={channelId} className="shrink-0 text-xs text-muted-foreground">
                        {channel}
                      </span>
                    </div>
                  );
                })}
              </div>
            </fieldset>
            <div>
              <button
                type="button"
                onClick={() => void saveTeamSettings()}
                disabled={isSavingTeamSettings}
                className={buttonStyles({ variant: 'primary' })}
              >
                {isSavingTeamSettings ? 'Saving...' : 'Save team settings'}
              </button>
            </div>
          </div>
        </div>

        {/* On a phone the preview sits with the sliders that move it, in Team identity. */}
        <div className="max-md:hidden">
          <TeamSymbolWell form={form} teamName={currentMember.teamName} />
        </div>
      </div>
    </section>
  );
}
