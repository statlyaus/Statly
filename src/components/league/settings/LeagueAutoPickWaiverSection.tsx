'use client';

import { useId } from 'react';
import { WholeNumberField } from '@/components/ui/WholeNumberField';
import type { LeagueSettingsForm } from './useLeagueSettings';

/** How auto-pick works (always on), and the FAAB budget (waivers are otherwise rolling priority). */
export function LeagueAutoPickWaiverSection({ form }: { form: LeagueSettingsForm }) {
  const titleId = useId();
  const { settings, setSettings, reportFieldError } = form;

  return (
    <section className="rounded-lg border border-border bg-card p-5" aria-labelledby={titleId}>
      <h3 id={titleId} className="text-base font-semibold text-foreground">
        Auto-pick and waivers
      </h3>
      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <p className="text-sm text-muted-foreground md:col-span-2">
          When a pick clock runs out, the draft always picks for that manager. It takes their queue
          first, then the best-rated player, and skips positions their team has already filled.
        </p>
        <WholeNumberField
          id="league-faab-budget"
          label={
            <>
              <abbr title="Free Agent Acquisition Budget" className="no-underline">
                FAAB
              </abbr>{' '}
              budget
            </>
          }
          optional
          min={1}
          placeholder="Off"
          hint={
            settings.format.leagueFormat === 'BLOODSUCKER'
              ? 'Bloodsucker leagues use rolling waivers, so there is no FAAB budget.'
              : 'Free Agent Acquisition Budget for blind waiver bids. Leave blank to use waiver priority order.'
          }
          disabled={settings.format.leagueFormat === 'BLOODSUCKER'}
          value={settings.waiver.faabBudget ?? null}
          // Empty means FAAB off; anything else must be a whole number of at least 1, as the API requires.
          onValueChange={(faabBudget) =>
            setSettings((current) => ({
              ...current,
              waiver: {
                ...current.waiver,
                faabBudget,
              },
            }))
          }
          onErrorChange={reportFieldError}
          inputClassName="h-10 rounded-md border border-border bg-field px-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-product-ring"
        />
      </div>
    </section>
  );
}
