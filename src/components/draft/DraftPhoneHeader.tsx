'use client';

import type { ReactNode } from 'react';

import { LeagueChatLauncherSlot } from '@/components/league/social/LeagueSocialWidgetProvider';
import { buttonStyles, chipStyles, focusInset } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import type { LivePickHeaderProps } from './LivePickHeader';
import { getOverdueDetail, getTimerAriaLabel } from './livePickHeaderCopy';
import { useLivePickClock } from './useLivePickClock';
import { useOverduePick } from './useOverduePick';

export type DraftPhoneView = 'players' | 'queue' | 'watchlist' | 'roster' | 'picks';

const VIEW_LABEL: Record<DraftPhoneView, ReactNode> = {
  players: 'Players',
  queue: 'Queue',
  watchlist: (
    <>
      Watch<span className="sr-only">list</span>
    </>
  ),
  roster: 'Team',
  picks: 'Picks',
};

const clockText = (seconds: number): string => {
  const safe = Math.max(0, Math.floor(seconds));
  if (safe >= 3_600) {
    const hours = Math.floor(safe / 3_600);
    const mins = Math.floor((safe % 3_600) / 60);
    const secs = safe % 60;
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
};

interface DraftPhoneHeaderProps extends Pick<
  LivePickHeaderProps,
  'draftData' | 'isYourTurn' | 'yourSlot' | 'onAudioAlert' | 'canMakePick' | 'onMakeOverduePick'
> {
  timePerPick: number;
  /** The board may be behind the server. */
  isStale: boolean;
  views: readonly { view: DraftPhoneView; count?: number }[];
  view: DraftPhoneView;
  onViewChange: (view: DraftPhoneView) => void;
  /** What a pick or queue change came back with; it hangs under the strip, over the list. */
  children?: ReactNode;
}

/**
 * The draft room's strip on phones: whose pick it is, the clock and the league chat, then the room's
 * lists. It stays under the room's bar while the page scrolls, so nothing has to float over a row.
 * On a short window, such as a phone on its side, it scrolls away and leaves the list room.
 */
export function DraftPhoneHeader({
  draftData,
  timePerPick,
  isYourTurn,
  yourSlot,
  onAudioAlert,
  canMakePick = false,
  onMakeOverduePick,
  isStale,
  views,
  view,
  onViewChange,
  children,
}: DraftPhoneHeaderProps): React.JSX.Element {
  const { timeLeft, timerState, sequence, nextUserPick, picksUntilYourTurn, clockAnnouncement } =
    useLivePickClock({ draftData, timePerPick, isYourTurn, yourSlot, onAudioAlert });
  const overduePick = useOverduePick(draftData.currentPick, onMakeOverduePick);

  const { phase } = timerState;
  const status = String(draftData.status).toUpperCase();
  const isRunning = status === 'LIVE';
  const isOverdue = isRunning && phase === 'OVERDUE';
  const canPickNow = canMakePick && isYourTurn;
  const canForcePick = Boolean(onMakeOverduePick);
  const onClock = sequence.current?.teamName || sequence.current?.displayName || 'On the clock';

  const title = isRunning
    ? isYourTurn
      ? 'Your pick'
      : onClock
    : ({
        PAUSED: 'Draft paused',
        COMPLETED: 'Draft complete',
        CANCELLED: 'Draft cancelled',
      }[status] ?? 'Not started yet');
  const pickLine = `Pick ${draftData.currentPick} of ${draftData.totalPicks}, round ${draftData.round}`;
  const waitLine =
    isYourTurn || !nextUserPick
      ? null
      : picksUntilYourTurn === 0
        ? 'This one is yours'
        : picksUntilYourTurn === 1
          ? 'You pick next'
          : `You pick in ${picksUntilYourTurn}`;
  const detail =
    status === 'COMPLETED'
      ? `All ${draftData.totalPicks} picks made`
      : status === 'CANCELLED'
        ? null
        : !isRunning && status !== 'PAUSED'
          ? nextUserPick
            ? `You have pick ${nextUserPick.overall} of ${draftData.totalPicks}`
            : null
          : isRunning && isStale
            ? 'Reconnecting. Picks are paused'
            : isOverdue
              ? getOverdueDetail({ canPickNow, canForcePick })
              : isRunning && phase === 'FINALIZING'
                ? 'Time is up. The pick is being made'
                : [pickLine, waitLine].filter(Boolean).join('. ');
  const showClock = isRunning || status === 'PAUSED';
  const isUrgent = isRunning && phase !== 'SYNCING' && timerState.tone === 'urgent';

  return (
    <div
      data-draft-phone-strip
      className="sticky top-[var(--draft-room-bar)] z-30 border-b border-border bg-card text-foreground [@media(max-height:500px)]:relative [@media(max-height:500px)]:top-0"
    >
      <section
        aria-label="Live draft status"
        className={cn(
          'flex min-h-14 flex-wrap items-center gap-x-2 gap-y-1 py-1.5 pl-4 pr-2',
          isRunning && isYourTurn && 'bg-warning text-warning-foreground'
        )}
      >
        <div className="min-w-0 flex-1">
          <p className="break-words text-base font-bold leading-tight">{title}</p>
          {detail ? <p className="text-xs leading-snug">{detail}</p> : null}
        </div>
        {showClock ? (
          <p
            role="timer"
            aria-label={getTimerAriaLabel(phase, timeLeft)}
            className={cn(
              'px-1.5 py-0.5 text-2xl font-bold leading-none tabular-nums',
              isUrgent && 'bg-destructive text-destructive-foreground'
            )}
          >
            {phase === 'SYNCING' ? '–:––' : clockText(timeLeft)}
          </p>
        ) : null}
        <LeagueChatLauncherSlot />
        {isOverdue && canForcePick && !canPickNow ? (
          <div className="w-full pb-1 pr-2">
            <button
              type="button"
              onClick={() => void overduePick.makeOverduePick()}
              disabled={overduePick.pending}
              aria-busy={overduePick.pending}
              className={buttonStyles({ variant: 'primary', className: 'w-full' })}
            >
              Make the pick now
            </button>
            {overduePick.error ? (
              <p role="alert" className="mt-1 text-sm text-destructive-text">
                {overduePick.error}
              </p>
            ) : null}
          </div>
        ) : null}
        <p
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className="sr-only"
          data-testid="pick-clock-announcer"
        >
          {clockAnnouncement}
        </p>
      </section>
      <div role="group" aria-label="Draft room lists" className="flex gap-1 px-3 py-1.5">
        {views.map(({ view: option, count }) => (
          <button
            key={option}
            type="button"
            aria-pressed={view === option}
            onClick={() => onViewChange(option)}
            className={cn(
              chipStyles({ picked: view === option }),
              focusInset,
              'min-w-11 flex-auto justify-center gap-1 px-1 text-xs'
            )}
          >
            <span>{VIEW_LABEL[option]}</span>
            {count ? <span className="tabular-nums">{count}</span> : null}
          </button>
        ))}
      </div>
      <div className="absolute inset-x-0 top-full bg-card">{children}</div>
    </div>
  );
}
