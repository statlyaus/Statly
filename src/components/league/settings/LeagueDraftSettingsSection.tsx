'use client';

import { TIME_PER_PICK_OPTIONS, type DraftPickOrderMode } from '@/lib/draftSettings';
import {
  fromDateTimeLocalValue,
  toDateTimeLocalValue,
  type LeagueSettingsDraftType,
} from './leagueSettingsNormalize';
import type { LeagueSettingsForm } from './useLeagueSettings';

/** Draft date, type, pick order, time per pick and time zone. */
export function LeagueDraftSettingsSection({ form }: { form: LeagueSettingsForm }) {
  const { settings, updateDraftSettings, draftStructureLock } = form;

  return (
    <section className="rounded-lg border border-border bg-card p-5">
      <h3 className="text-base font-semibold text-foreground">Draft Settings</h3>
      {draftStructureLock && (
        <p className="mt-1 text-sm text-muted-foreground">{draftStructureLock}</p>
      )}
      <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
          Draft Date
          <input
            type="datetime-local"
            value={toDateTimeLocalValue(settings.draft.draftDate)}
            onChange={(event) =>
              updateDraftSettings({ draftDate: fromDateTimeLocalValue(event.target.value) })
            }
            className="h-10 rounded-md border border-border bg-field px-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-bar"
          />
        </label>
        <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
          Draft Type
          <select
            value={settings.draft.draftType}
            disabled={Boolean(draftStructureLock)}
            onChange={(event) =>
              updateDraftSettings({
                draftType: event.target.value as LeagueSettingsDraftType,
              })
            }
            className="h-10 rounded-md border border-border bg-field px-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-bar"
          >
            <option value="snake">Snake</option>
            <option value="linear">Linear</option>
          </select>
        </label>
        <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
          Pick Order
          <select
            value={settings.draft.pickOrder}
            disabled={Boolean(draftStructureLock)}
            onChange={(event) =>
              updateDraftSettings({ pickOrder: event.target.value as DraftPickOrderMode })
            }
            className="h-10 rounded-md border border-border bg-field px-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-bar"
          >
            <option value="random">Random</option>
            <option value="manual">Manual</option>
          </select>
        </label>
        <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
          Time Per Pick
          <select
            value={settings.draft.timePerPick}
            onChange={(event) =>
              updateDraftSettings({
                timePerPick: Number.parseInt(event.target.value, 10),
              })
            }
            className="h-10 rounded-md border border-border bg-field px-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-bar"
          >
            {TIME_PER_PICK_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
          Time Zone
          <input
            type="text"
            value={settings.draft.timeZone}
            onChange={(event) => updateDraftSettings({ timeZone: event.target.value })}
            className="h-10 rounded-md border border-border bg-field px-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-bar"
          />
        </label>
      </div>
    </section>
  );
}
