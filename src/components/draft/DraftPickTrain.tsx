import type { ReactElement } from 'react';
import { CheckCircle, Circle, Clock } from 'lucide-react';

import { ClubSquare } from '@/components/ui/ClubSquare';
import { cn } from '@/lib/utils';
import type { DraftPickTrainState, DraftPickTrainSlot } from '@/lib/mappers/draftUiMappers';

import { formatClock } from './livePickHeaderCopy';

type DraftPickTrainProps = {
  state: DraftPickTrainState;
  timeLeft?: number;
  className?: string;
};

function formatTime(seconds: number): string {
  return formatClock(seconds);
}

function getStatusLabel(slot: DraftPickTrainSlot): string {
  if (slot.status === 'current') return 'On the clock';
  if (slot.isUserPick && slot.status === 'upcoming') return 'Your next pick';
  if (slot.status === 'completed' && slot.isKeeper) return 'Keeper';
  if (slot.status === 'completed') return 'Completed';

  return 'Upcoming';
}

function getSlotClasses(slot: DraftPickTrainSlot): string {
  if (slot.status === 'current') {
    return 'border-product-ring bg-muted text-foreground';
  }

  if (slot.isUserPick && slot.status === 'upcoming') {
    return 'border-warning bg-muted text-foreground';
  }

  if (slot.status === 'completed') {
    return 'border-success bg-muted text-foreground';
  }

  return 'border-border bg-muted text-foreground';
}

function getSlotAccentClass(slot: DraftPickTrainSlot): string {
  if (slot.status === 'current') return 'bg-product-accent';
  if (slot.isUserPick && slot.status === 'upcoming') {
    return 'bg-warning';
  }
  if (slot.status === 'completed') return 'bg-success';

  return 'bg-border';
}

function getStatusBadgeClasses(slot: DraftPickTrainSlot): string {
  if (slot.isUserPick && slot.status === 'upcoming') {
    return 'border-warning bg-warning/20 text-foreground';
  }

  if (slot.status === 'current') {
    return 'border-product-ring bg-accent text-foreground';
  }

  if (slot.status === 'completed') {
    return 'border-success bg-success-soft text-foreground';
  }

  return 'border-border bg-field text-foreground';
}

function getResultPanelClasses(slot: DraftPickTrainSlot): string {
  if (slot.isUserPick && slot.status === 'upcoming') {
    return 'border-warning/50 bg-field text-foreground';
  }

  if (slot.status === 'current') {
    return 'border-product-ring/50 bg-field text-foreground';
  }

  if (slot.status === 'completed') {
    return 'border-success/50 bg-field text-foreground';
  }

  return 'border-border bg-field text-foreground';
}

function StatusIcon({ slot }: { slot: DraftPickTrainSlot }) {
  if (slot.status === 'completed') {
    return <CheckCircle className="size-4" aria-hidden="true" />;
  }

  if (slot.status === 'current') {
    return <Clock className="size-4" aria-hidden="true" />;
  }

  return <Circle className="size-4" aria-hidden="true" />;
}

export default function DraftPickTrain({
  state,
  timeLeft,
  className,
}: DraftPickTrainProps): ReactElement {
  return (
    // The task contract requires this section to explicitly expose role="region".
    // eslint-disable-next-line jsx-a11y/no-redundant-roles
    <section
      role="region"
      aria-label="Draft pick train"
      className={cn(
        'overflow-hidden border border-t-4 border-border border-t-product-ring bg-card text-foreground',
        className
      )}
    >
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-normal text-muted-foreground">
            Draft pick train
          </p>
          <p className="mt-1 text-sm font-medium text-foreground">
            Pick {state.currentPick} of {state.totalPicks}
          </p>
        </div>
        {typeof timeLeft === 'number' && (
          <p className="shrink-0 border border-border bg-muted px-2 py-1 text-xs font-medium text-muted-foreground">
            {formatTime(timeLeft)}
          </p>
        )}
      </div>

      {/* One sideways row at every width, so the train never wraps or regrows as the draft moves
          (Apple, Collections). The list takes focus for keyboard scrolling. */}
      <ol
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- A sideways list needs a keyboard-scroll target.
        tabIndex={0}
        className="grid auto-cols-[minmax(13.5rem,1fr)] grid-flow-col gap-3 overflow-x-auto px-4 py-4 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-solid focus-visible:outline-ring"
        aria-label="Draft picks"
      >
        {state.slots.map((slot) => {
          const label = getStatusLabel(slot);
          const teamLabel = slot.teamName || slot.displayName;

          return (
            <li
              key={`${slot.round}-${slot.overall}-${slot.slot}`}
              className={cn(
                'relative flex min-h-[11rem] min-w-[13.5rem] flex-col gap-3 overflow-hidden border p-3',
                getSlotClasses(slot)
              )}
            >
              <span
                className={cn('absolute inset-x-0 top-0 h-1', getSlotAccentClass(slot))}
                aria-hidden="true"
              />
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 pt-1">
                  <p className="text-[0.6875rem] font-semibold uppercase leading-5 text-muted-foreground">
                    Round {slot.round} / Pick {slot.overall}
                  </p>
                  <p className="mt-0.5 truncate text-sm font-semibold leading-5">
                    Slot {slot.slot}
                  </p>
                </div>
                <span
                  className={cn(
                    'inline-flex max-w-[8.5rem] shrink-0 items-center gap-1 rounded-cut border px-2 py-1 text-[0.6875rem] font-semibold leading-4',
                    getStatusBadgeClasses(slot)
                  )}
                >
                  <StatusIcon slot={slot} />
                  <span className="truncate">{label}</span>
                </span>
              </div>

              <div className="min-w-0">
                <p
                  className="line-clamp-2 break-words text-base font-semibold leading-6"
                  title={teamLabel}
                >
                  {teamLabel}
                </p>
                {slot.teamName && slot.teamName !== slot.displayName && (
                  <p
                    className="mt-1 line-clamp-2 break-words text-sm text-muted-foreground"
                    title={slot.displayName}
                  >
                    {slot.displayName}
                  </p>
                )}
                {slot.tradedFromName && (
                  <p
                    className="mt-1 truncate text-xs text-muted-foreground"
                    title={`Traded from ${slot.tradedFromName}`}
                  >
                    Via {slot.tradedFromName}
                  </p>
                )}
              </div>

              {slot.player ? (
                <div
                  className={cn(
                    'mt-auto flex min-h-14 items-center gap-3 border p-2',
                    getResultPanelClasses(slot)
                  )}
                >
                  <div className="min-w-0">
                    <p
                      className="line-clamp-2 break-words text-sm font-semibold"
                      title={slot.player.name}
                    >
                      {slot.player.name}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                      <span>{slot.player.position}</span>
                      <span aria-hidden="true">/</span>
                      <ClubSquare club={slot.player.club} />
                    </p>
                  </div>
                </div>
              ) : (
                <p
                  className={cn(
                    'mt-auto border px-3 py-2 text-sm font-medium',
                    getResultPanelClasses(slot)
                  )}
                >
                  Selection pending
                </p>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
