'use client';

import { useId } from 'react';
import { TIME_PER_PICK_OPTIONS, type DraftPickOrderMode } from '@/lib/draftSettings';
import { COMMON_TIMEZONES } from '@/lib/timezone';
import {
  fromDateTimeLocalValue,
  toDateTimeLocalValue,
  type LeagueSettingsDraftType,
} from './leagueSettingsNormalize';
import type { LeagueSettingsForm } from './useLeagueSettings';

/** Draft date, type, pick order, time per pick and time zone. */
export function LeagueDraftSettingsSection({ form }: { form: LeagueSettingsForm }) {
  const titleId = useId();
  const { settings, updateDraftSettings, draftStructureLock } = form;
  // A zone saved before the menu existed, or set through the API, stays listed so it is not lost.
  const savedZone = settings.draft.timeZone;
  const timeZoneOptions = COMMON_TIMEZONES.some((option) => option.value === savedZone)
    ? COMMON_TIMEZONES
    : [{ value: savedZone, label: savedZone }, ...COMMON_TIMEZONES];

  return (
    <section className="rounded-lg border border-border bg-card p-5" aria-labelledby={titleId}>
      <h3 id={titleId} className="text-base font-semibold text-foreground">
        Draft settings
      </h3>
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
        <div className="flex flex-col gap-2">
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
          <p className="text-xs font-normal leading-5 text-muted-foreground">
            {settings.draft.draftType === 'linear'
              ? 'Pick order stays the same in every round.'
              : 'Pick order reverses each round.'}
          </p>
        </div>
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
          Time zone
          <select
            value={settings.draft.timeZone}
            onChange={(event) => updateDraftSettings({ timeZone: event.target.value })}
            className="h-10 rounded-md border border-border bg-field px-3 text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-bar"
          >
            {timeZoneOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>
    </section>
  );
}
