'use client';

import { useId } from 'react';
import { fieldStyles } from '@/components/ui/controlStyles';
import {
  DEFAULT_OVERNIGHT_PAUSE_WINDOW,
  isValidOvernightHour,
  OVERNIGHT_HOUR_OPTIONS,
} from '@/lib/draftQuietHours';
import {
  getBenchSizeFromPositionLimits,
  getRosterSizeFromPositionLimits,
  isSlowDraftPickSeconds,
  TIME_PER_PICK_OPTIONS,
  type DraftPickOrderMode,
} from '@/lib/draftSettings';
import { MAX_KEEPER_COUNT } from '@/lib/keeperRules';
import { COMMON_TIMEZONES } from '@/lib/timezone';
import {
  fromDateTimeLocalValue,
  toDateTimeLocalValue,
  type LeagueSettingsDraftType,
} from './leagueSettingsNormalize';
import type { LeagueSettingsForm } from './useLeagueSettings';

/** Draft date, type, pick order, time per pick and time zone. */
export function LeagueDraftSettingsSection({
  form,
}: {
  form: LeagueSettingsForm;
}): React.JSX.Element {
  const titleId = useId();
  const { settings, updateDraftSettings, draftStructureLock } = form;
  // A zone saved before the menu existed, or set through the API, stays listed so it is not lost.
  const savedZone = settings.draft.timeZone;
  const timeZoneOptions = COMMON_TIMEZONES.some((option) => option.value === savedZone)
    ? COMMON_TIMEZONES
    : [{ value: savedZone, label: savedZone }, ...COMMON_TIMEZONES];
  const maxKeepersAllowed = settings.roster?.positionLimits
    ? Math.min(
        MAX_KEEPER_COUNT,
        getRosterSizeFromPositionLimits(settings.roster.positionLimits) +
          getBenchSizeFromPositionLimits(settings.roster.positionLimits)
      )
    : MAX_KEEPER_COUNT;
  const keeperCount = settings.draft.keeperCount ?? 0;
  const keeperOptions = Array.from({ length: maxKeepersAllowed + 1 }, (_, index) => index);

  return (
    <section className="border border-border bg-card p-5 max-md:p-4" aria-labelledby={titleId}>
      <h3 id={titleId} className="heading-card text-foreground">
        Draft settings
      </h3>
      {draftStructureLock && (
        <p className="mt-1 text-sm text-muted-foreground">{draftStructureLock}</p>
      )}
      <div className="mt-4 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
          Draft date
          <input
            type="datetime-local"
            value={toDateTimeLocalValue(settings.draft.draftDate, settings.draft.timeZone)}
            onChange={(event) =>
              updateDraftSettings({
                draftDate: fromDateTimeLocalValue(event.target.value, settings.draft.timeZone),
              })
            }
            className={fieldStyles()}
          />
        </label>
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
            Draft type
            <select
              value={settings.draft.draftType}
              disabled={Boolean(draftStructureLock)}
              onChange={(event) =>
                updateDraftSettings({
                  draftType: event.target.value as LeagueSettingsDraftType,
                })
              }
              className={fieldStyles()}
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
          Pick order
          <select
            value={settings.draft.pickOrder}
            disabled={Boolean(draftStructureLock)}
            onChange={(event) =>
              updateDraftSettings({ pickOrder: event.target.value as DraftPickOrderMode })
            }
            className={fieldStyles()}
          >
            <option value="random">Random</option>
            <option value="manual">Manual</option>
          </select>
        </label>
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
            Time per pick
            <select
              value={settings.draft.timePerPick}
              onChange={(event) => {
                const nextSeconds = Number.parseInt(event.target.value, 10);
                updateDraftSettings({
                  timePerPick: nextSeconds,
                  ...(isSlowDraftPickSeconds(nextSeconds)
                    ? {}
                    : { overnightPauseStartHour: null, overnightPauseEndHour: null }),
                });
              }}
              className={fieldStyles()}
            >
              {TIME_PER_PICK_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          {isSlowDraftPickSeconds(settings.draft.timePerPick) && (
            <p className="text-xs font-normal leading-5 text-muted-foreground">
              Slow draft — coaches draft asynchronously across the day.
            </p>
          )}
        </div>
        <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
          Time zone
          <select
            value={settings.draft.timeZone}
            onChange={(event) => {
              const timeZone = event.target.value;
              const { draftDate, keeperLockAt, timeZone: previousZone } = settings.draft;
              // Dates are stored as instants, so a time on screen is read again in the new zone.
              const sameClockTime = (instant: string) =>
                fromDateTimeLocalValue(toDateTimeLocalValue(instant, previousZone), timeZone);
              updateDraftSettings({
                timeZone,
                // A draft that has started keeps the time it started.
                ...(draftStructureLock
                  ? {}
                  : {
                      draftDate: sameClockTime(draftDate),
                      ...(keeperLockAt ? { keeperLockAt: sameClockTime(keeperLockAt) } : {}),
                    }),
              });
            }}
            className={fieldStyles()}
          >
            {timeZoneOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-col gap-2">
          <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
            Keepers per team
            <select
              value={Math.min(keeperCount, maxKeepersAllowed)}
              disabled={Boolean(draftStructureLock)}
              onChange={(event) => {
                const nextCount = Number.parseInt(event.target.value, 10);
                updateDraftSettings({
                  keeperCount: nextCount,
                  ...(nextCount === 0 ? { keeperLockAt: null } : {}),
                });
              }}
              className={fieldStyles()}
            >
              {keeperOptions.map((count) => (
                <option key={count} value={count}>
                  {count === 0 ? '0 (Redraft)' : `${count} ${count === 1 ? 'keeper' : 'keepers'}`}
                </option>
              ))}
            </select>
          </label>
          <p className="text-xs font-normal leading-5 text-muted-foreground">
            {keeperCount === 0
              ? 'Full redraft every season.'
              : 'Teams can retain players from last season before draft start.'}
          </p>
        </div>
        {keeperCount > 0 && (
          <div className="flex flex-col gap-2">
            <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
              Keeper lock deadline
              <input
                type="datetime-local"
                value={
                  settings.draft.keeperLockAt
                    ? toDateTimeLocalValue(settings.draft.keeperLockAt, settings.draft.timeZone)
                    : ''
                }
                disabled={Boolean(draftStructureLock)}
                onChange={(event) =>
                  updateDraftSettings({
                    keeperLockAt: event.target.value
                      ? fromDateTimeLocalValue(event.target.value, settings.draft.timeZone)
                      : null,
                  })
                }
                className={fieldStyles()}
              />
            </label>
            <p className="text-xs font-normal leading-5 text-muted-foreground">
              Optional. After this time, only commissioners can change keepers.
            </p>
          </div>
        )}
      </div>
      {isSlowDraftPickSeconds(settings.draft.timePerPick) && (
        <div className="mt-4 border-t border-border pt-4">
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium text-foreground">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={
                isValidOvernightHour(settings.draft.overnightPauseStartHour) &&
                isValidOvernightHour(settings.draft.overnightPauseEndHour)
              }
              onChange={(event) => {
                if (event.target.checked) {
                  updateDraftSettings({
                    overnightPauseStartHour: DEFAULT_OVERNIGHT_PAUSE_WINDOW.startHour,
                    overnightPauseEndHour: DEFAULT_OVERNIGHT_PAUSE_WINDOW.endHour,
                  });
                } else {
                  updateDraftSettings({
                    overnightPauseStartHour: null,
                    overnightPauseEndHour: null,
                  });
                }
              }}
            />
            Pause slow-draft clock overnight ({settings.draft.timeZone})
          </label>
          {isValidOvernightHour(settings.draft.overnightPauseStartHour) &&
            isValidOvernightHour(settings.draft.overnightPauseEndHour) && (
              <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:max-w-lg">
                <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
                  Pause from
                  <select
                    value={settings.draft.overnightPauseStartHour}
                    onChange={(event) =>
                      updateDraftSettings({
                        overnightPauseStartHour: Number.parseInt(event.target.value, 10),
                      })
                    }
                    className={fieldStyles()}
                  >
                    {OVERNIGHT_HOUR_OPTIONS.map((option) => (
                      <option
                        key={option.value}
                        value={option.value}
                        disabled={option.value === settings.draft.overnightPauseEndHour}
                      >
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
                  Resume at
                  <select
                    value={settings.draft.overnightPauseEndHour}
                    onChange={(event) =>
                      updateDraftSettings({
                        overnightPauseEndHour: Number.parseInt(event.target.value, 10),
                      })
                    }
                    className={fieldStyles()}
                  >
                    {OVERNIGHT_HOUR_OPTIONS.map((option) => (
                      <option
                        key={option.value}
                        value={option.value}
                        disabled={option.value === settings.draft.overnightPauseStartHour}
                      >
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
        </div>
      )}
    </section>
  );
}
