'use client';

import { useId } from 'react';
import type { League } from '@/types/leagues';
import { MAX_LEAGUE_TEAMS, MIN_LEAGUE_TEAMS } from '@/lib/leagues/leagueCapacity';
import { WholeNumberField } from '@/components/ui/WholeNumberField';
import { SeasonYearControl } from './SeasonYearControl';
import type { LeagueSettingsForm } from './useLeagueSettings';

/** League name, code, team cap, season year and how many teams have joined. */
export function LeagueBasicsSection({
  form,
  league,
  memberCount,
  currentUserId,
}: {
  form: LeagueSettingsForm;
  league: League;
  memberCount: number;
  currentUserId?: string;
}) {
  const titleId = useId();
  const { settings, updateLeagueSettings, teamFillPercent, reportFieldError } = form;

  return (
    <section className="rounded-lg border border-border bg-card p-5" aria-labelledby={titleId}>
      <h3 id={titleId} className="text-base font-semibold text-foreground">
        Basic information
      </h3>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
          League name
          <input
            type="text"
            autoComplete="off"
            autoCorrect="off"
            value={settings.league.name}
            onChange={(event) => updateLeagueSettings({ name: event.target.value })}
            className="h-10 rounded-md border border-border bg-field px-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-product-ring disabled:bg-muted"
          />
        </label>
        {/* Nobody can change the code, so it reads as text people can select and copy, not a field. */}
        <div className="flex flex-col gap-2 text-sm font-medium text-foreground">
          <span>League code</span>
          <code className="select-all pt-2 font-sans text-base font-semibold text-foreground">
            {settings.league.code}
          </code>
        </div>
        <WholeNumberField
          id="league-max-teams"
          label="Max teams"
          min={MIN_LEAGUE_TEAMS}
          max={MAX_LEAGUE_TEAMS}
          value={settings.league.maxTeams}
          onValueChange={(maxTeams) => updateLeagueSettings({ maxTeams })}
          onErrorChange={reportFieldError}
          inputClassName="h-10 rounded-md border border-border bg-field px-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-product-ring"
        />
        <SeasonYearControl leagueId={league.id} currentUserId={currentUserId} />
        <div className="flex flex-col gap-2 text-sm font-medium text-foreground">
          Team count
          <div className="pt-1">
            <div className="flex items-center justify-between text-sm">
              <span>{memberCount} teams filled</span>
              <span>{settings.league.maxTeams} max</span>
            </div>
            <div
              role="meter"
              aria-label="Teams filled"
              aria-valuenow={memberCount}
              aria-valuemin={0}
              aria-valuemax={settings.league.maxTeams}
              className="mt-3 h-2 rounded-full bg-muted"
            >
              <div
                className="h-2 rounded-full bg-product-accent"
                style={{ width: `${teamFillPercent}%` }}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
