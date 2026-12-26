'use client';

/**
 * The draft room's clock card: status, round, the live pick clock and its progress bar, the
 * viewer's next pick, the commissioner's overdue-pick button, and the pick train below.
 */

import type { ReactElement } from 'react';
import { Clock } from 'lucide-react';

import DraftPickTrain from '@/components/draft/DraftPickTrain';
import {
  formatClock,
  getHeaderCopy,
  getOverdueDetail,
  getStatusCopy,
  getTimerAriaLabel,
  normalizeDraftStatus,
} from '@/components/draft/livePickHeaderCopy';
import { useLivePickClock, type PickAlert } from '@/components/draft/useLivePickClock';
import { useOverduePick } from '@/components/draft/useOverduePick';
import { buttonStyles } from '@/components/ui/controlStyles';
import {
  formatHourLabel,
  formatOvernightPauseWindow,
  isTimeInQuietHours,
  normalizeOvernightPauseWindow,
} from '@/lib/draftQuietHours';
import { formatPickDuration, isSlowDraftPickSeconds } from '@/lib/draftSettings';
import type { LivePickHeaderData } from '@/lib/mappers/draftUiMappers';

export interface LivePickHeaderProps {
  draftData: LivePickHeaderData;
  timePerPick?: number; // seconds
  isYourTurn: boolean;
  yourSlot?: number;
  onAudioAlert?: (type: PickAlert) => void;
  className?: string;
  /** The room would take a pick from this viewer right now (on the clock, board up to date). */
  canMakePick?: boolean;
  /** Given only to a commissioner: makes the overdue pick; a rejection's message is shown. */
  onMakeOverduePick?: () => Promise<void>;
}

export default function LivePickHeader({
  draftData,
  timePerPick = 120,
  isYourTurn,
  yourSlot,
  onAudioAlert,
  className = '',
  canMakePick = false,
  onMakeOverduePick,
}: LivePickHeaderProps): ReactElement {
  const overduePick = useOverduePick(draftData?.currentPick, onMakeOverduePick);
  const {
    timeLeft,
    timerState,
    sequence,
    nextUserPick,
    picksUntilYourTurn,
    clockAnnouncement,
    pickTrainState,
  } = useLivePickClock({ draftData, timePerPick, isYourTurn, yourSlot, onAudioAlert });

  // Validation - return error state if no valid data
  if (!draftData?.participants?.length) {
    return (
      <section
        className={`w-full px-4 pt-4 sm:px-6 lg:px-8 ${className}`}
        role="banner"
        aria-label="Live draft status"
      >
        <div className="border border-destructive/20 bg-destructive/5 px-5 py-4 text-center">
          <p className="text-sm font-medium text-destructive-text">
            Draft state unavailable. Reload to reconnect.
          </p>
        </div>
      </section>
    );
  }
  const timerPercent = timerState.percentRemaining;
  const timerTone =
    timerState.tone === 'urgent'
      ? {
          badge: 'border-destructive bg-destructive text-destructive-foreground',
          bar: 'bg-destructive',
          rail: 'bg-destructive/15',
          label: timerState.label,
        }
      : timerState.tone === 'warning'
        ? {
            badge: 'border-warning bg-warning text-warning-foreground',
            bar: 'bg-warning',
            rail: 'bg-warning/20',
            label: timerState.label,
          }
        : timerState.tone === 'complete'
          ? {
              badge: 'border-success bg-success text-brand-bar-foreground',
              bar: 'bg-success',
              rail: 'bg-success-soft',
              label: timerState.label,
            }
          : timerState.tone === 'neutral'
            ? {
                badge: 'border-border bg-muted text-muted-foreground',
                bar: 'bg-muted-foreground',
                rail: 'bg-muted',
                label: timerState.label,
              }
            : {
                badge: 'border-foreground bg-accent text-foreground',
                bar: 'bg-foreground',
                rail: 'bg-accent',
                label: timerState.label,
              };
  const canPickNow = canMakePick && isYourTurn;
  const statusCopy = getHeaderCopy(
    timerState.phase,
    getStatusCopy(normalizeDraftStatus(draftData?.status), sequence.current, draftData.currentPick),
    getOverdueDetail({ canPickNow, canForcePick: Boolean(onMakeOverduePick) })
  );
  const showOverduePickButton =
    timerState.phase === 'OVERDUE' && Boolean(onMakeOverduePick) && !canPickNow;
  const timerDisplay = timerState.phase === 'SYNCING' ? '—' : formatClock(timeLeft);
  const timerAriaLabel = getTimerAriaLabel(timerState.phase, timeLeft);
  const effectiveDuration = draftData.clock?.durationSeconds ?? timePerPick;
  // Use the league's configured timePerPick for the pace badge so neither pause/resume narrowing
  // nor overnight quiet-hours extension distorts the slow-draft pace label.
  const quietWindow = isSlowDraftPickSeconds(timePerPick)
    ? normalizeOvernightPauseWindow(
        draftData.overnightPauseStartHour,
        draftData.overnightPauseEndHour
      )
    : null;
  const quietWindowLabel = formatOvernightPauseWindow(quietWindow);
  const inQuietHoursNow =
    timerState.phase === 'LIVE' &&
    quietWindow !== null &&
    isTimeInQuietHours(new Date(), draftData.timeZone ?? 'UTC', quietWindow);

  return (
    <section
      className={`w-full px-4 pt-4 sm:px-6 lg:px-8 ${className}`}
      role="banner"
      aria-label="Live draft status"
    >
      <div className="flex min-w-0 flex-col gap-4">
        <div
          className={` border border-t-4 border-border p-4 text-foreground ${
            isYourTurn ? 'border-t-warning bg-warning/20' : 'border-t-foreground bg-card'
          }`}
          role="region"
          aria-label="Draft clock"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center rounded-cut border border-product-ring bg-accent px-2.5 py-1 text-xs font-semibold text-foreground">
                {statusCopy.title}
              </span>
              <span className="border border-border bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
                Round {draftData.round} / {draftData.direction}
              </span>
              {isSlowDraftPickSeconds(timePerPick) && (
                <span className="border border-border bg-muted px-2.5 py-1 text-xs font-medium text-foreground">
                  Slow draft · {formatPickDuration(timePerPick)}
                </span>
              )}
              {quietWindowLabel && (
                <span className="border border-border bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
                  {inQuietHoursNow
                    ? `Quiet hours active (resumes ${formatHourLabel(quietWindow!.endHour)})`
                    : `Overnight pause · ${quietWindowLabel}`}
                </span>
              )}
              {isYourTurn && (
                <span className="border border-warning bg-warning px-3 py-1 text-sm font-bold text-warning-foreground">
                  {/* Visual only: the pick clock announcer speaks the turn once. */}
                  Your turn
                </span>
              )}
            </div>

            <span className={` border px-2 py-1 text-xs font-semibold ${timerTone.badge}`}>
              {timerTone.label}
            </span>
          </div>

          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-medium uppercase tracking-normal text-muted-foreground">
                Live pick clock
              </p>
              <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{statusCopy.detail}</p>
              {showOverduePickButton && (
                <div className="mt-2 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void overduePick.makeOverduePick()}
                    disabled={overduePick.pending}
                    aria-busy={overduePick.pending}
                    className={buttonStyles({ variant: 'primary' })}
                  >
                    Make the pick now
                  </button>
                  {overduePick.error && (
                    <p role="alert" className="text-sm text-destructive-text">
                      {overduePick.error}
                    </p>
                  )}
                </div>
              )}
              <div
                className="mt-2 flex items-baseline gap-2 font-display text-5xl font-semibold tracking-normal tabular-nums text-foreground"
                role="timer"
                aria-label={timerAriaLabel}
              >
                <Clock
                  className={`h-6 w-6 ${timerState.phase === 'LIVE' && timeLeft <= 10 ? 'text-destructive-text' : 'text-muted-foreground'}`}
                  aria-hidden="true"
                />
                <span className={timerState.phase === 'LIVE' && timeLeft <= 10 ? 'font-bold' : ''}>
                  {timerDisplay}
                </span>
              </div>
              <p
                role="status"
                aria-live="polite"
                aria-atomic="true"
                className="sr-only"
                data-testid="pick-clock-announcer"
              >
                {clockAnnouncement}
              </p>
            </div>

            {!isYourTurn && picksUntilYourTurn > 0 && (
              <div
                className={`inline-flex rounded-cut border px-3 py-2 text-sm font-medium ${
                  picksUntilYourTurn === 1
                    ? 'border-warning bg-warning text-warning-foreground'
                    : 'border-border bg-muted text-muted-foreground'
                }`}
                role="status"
                aria-live="polite"
                aria-label={`Your next pick is pick ${nextUserPick?.overall}`}
              >
                Your next pick: Pick {nextUserPick?.overall}
              </div>
            )}
          </div>

          <div className={`mt-4 h-2 overflow-hidden ${timerTone.rail}`}>
            <div
              className={`h-full transition-all duration-1000 motion-reduce:transition-none ${timerTone.bar}`}
              style={{ width: `${timerPercent}%` }}
              role="progressbar"
              aria-valuenow={timeLeft}
              aria-valuemin={0}
              aria-valuemax={effectiveDuration}
              aria-label={`Pick timer: ${timerPercent}% remaining`}
            />
          </div>
        </div>

        <DraftPickTrain state={pickTrainState} timeLeft={timeLeft} />
      </div>
    </section>
  );
}
