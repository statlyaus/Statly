import { useId } from 'react';
import type { LeagueMember } from '@/types/leagues';
import { buttonStyles } from '@/components/ui/controlStyles';
import type { TeamNotificationToggleKey } from './teamSettingsModel';
import { TeamSymbolWell } from './TeamSymbolWell';
import type { TeamSettingsForm } from './useTeamSettings';

/** Team name and notification toggles, with the team symbol preview beside them. */
export function TeamDetailsSection({
  form,
  currentMember,
}: {
  form: TeamSettingsForm;
  currentMember: LeagueMember;
}) {
  const titleId = useId();
  const {
    teamName,
    setTeamName,
    notificationSettings,
    updateNotificationSetting,
    isSavingTeamSettings,
    saveTeamSettings,
  } = form;

  return (
    <section className="rounded-lg border border-border bg-card p-5" aria-labelledby={titleId}>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(280px,360px)] lg:items-start">
        <div>
          <h3 id={titleId} className="text-base font-semibold text-foreground">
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
                className="h-10 rounded-md border border-border bg-field px-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-bar"
              />
            </label>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-foreground">Notifications</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {(
                  [
                    ['tradePush', 'Trade offers'],
                    ['waiverPush', 'Waiver updates'],
                    ['draftReminder', 'Draft reminders'],
                    ['scoringAlerts', 'Scoring alerts'],
                  ] satisfies Array<[TeamNotificationToggleKey, string]>
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border border-border bg-muted px-3 text-sm font-medium text-foreground"
                  >
                    <input
                      type="checkbox"
                      checked={notificationSettings[key]}
                      onChange={(event) => updateNotificationSetting(key, event.target.checked)}
                      className="size-4 rounded border-border text-brand-bar focus:ring-brand-bar"
                    />
                    {label}
                  </label>
                ))}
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

        <TeamSymbolWell form={form} teamName={currentMember.teamName} />
      </div>
    </section>
  );
}
