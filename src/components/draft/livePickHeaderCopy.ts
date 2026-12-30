import type { buildDraftRoomSequence } from '@/lib/draftRoomSequencing';

export const TIME_UP = 'Time is up.';
const CLOCK_MILESTONES = [
  { at: 0, text: TIME_UP },
  { at: 10, text: '10 seconds left.' },
  { at: 30, text: '30 seconds left.' },
  { at: 300, text: '5 minutes left.' },
  { at: 3600, text: '1 hour left.' },
] as const;

/** The most urgent milestone crossed between two observed clock readings, if any. */
export function getCrossedClockMilestone(previous: number, current: number): string | null {
  return (
    CLOCK_MILESTONES.find((milestone) => previous > milestone.at && current <= milestone.at)
      ?.text ?? null
  );
}

export function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  if (safe >= 3_600) {
    const hours = Math.floor(safe / 3_600);
    const mins = Math.floor((safe % 3_600) / 60);
    return `${hours}h ${mins}m`;
  }
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

const DRAFT_STATUSES = [
  'SCHEDULED',
  'LOBBY',
  'COUNTDOWN',
  'LIVE',
  'COMPLETED',
  'PAUSED',
  'CANCELLED',
  'WAITING',
] as const;
export type HeaderDraftStatus = (typeof DRAFT_STATUSES)[number];

/** An unknown or missing status reads as WAITING. */
export function normalizeDraftStatus(status: string | undefined): HeaderDraftStatus {
  return (DRAFT_STATUSES as readonly string[]).includes(status ?? '')
    ? (status as HeaderDraftStatus)
    : 'WAITING';
}

type CurrentPick = ReturnType<typeof buildDraftRoomSequence>['current'];

/** The headline and sentence for the room's status, before any clock phase overrides them. */
export function getStatusCopy(
  normalizedStatus: HeaderDraftStatus,
  current: CurrentPick,
  currentPick: number
): { title: string; detail: string } {
  return (
    {
      SCHEDULED: {
        title: 'Draft scheduled',
        detail:
          'The room is ready. Participants can prepare queues before the league owner starts the draft.',
      },
      LOBBY: {
        title: 'Draft lobby',
        detail: 'The lobby is open for final queue and roster checks.',
      },
      COUNTDOWN: {
        title: 'Draft scheduled',
        detail: 'The room is open. The draft is waiting for its start time.',
      },
      LIVE: {
        title: current ? `Pick ${current.overall}` : `Pick ${currentPick}`,
        detail: current ? `${current.displayName} is on the clock.` : 'The draft clock is live.',
      },
      PAUSED: {
        title: 'Draft paused',
        detail: 'The clock is stopped until the league owner resumes the room.',
      },
      COMPLETED: {
        title: 'Draft complete',
        detail: 'All picks are finalised and the draft history is available for review.',
      },
      CANCELLED: {
        title: 'Draft cancelled',
        detail: 'This draft is no longer accepting picks.',
      },
      WAITING: {
        title: 'Draft starting soon',
        detail: 'Waiting for participants and final room readiness before the draft begins.',
      },
    }[normalizedStatus] ?? {
      title: 'Draft room',
      detail: 'The room is loading the latest draft state.',
    }
  );
}

/** Who can still make an overdue pick, from the viewer's side. */
export function getOverdueDetail({
  canPickNow,
  canForcePick,
}: {
  canPickNow: boolean;
  canForcePick: boolean;
}): string {
  // A pick after the deadline is made by the auto-pick rule, so choosing a player now gets that.
  return canPickNow
    ? 'Your time ran out. Picking now gives you your auto-pick: your queue first, then the best-rated player who fits.'
    : canForcePick
      ? 'This pick is overdue.'
      : 'This pick is overdue. The commissioner can make it.';
}

/** Overdue, finalising and syncing clocks replace the status copy. */
export function getHeaderCopy(
  phase: string,
  statusCopy: { title: string; detail: string },
  overdueDetail: string
): { title: string; detail: string } {
  return phase === 'OVERDUE'
    ? { title: 'Pick overdue', detail: overdueDetail }
    : phase === 'FINALIZING'
      ? {
          title: 'Finalising pick',
          detail: 'The deadline has passed. Waiting for the server to persist the selection.',
        }
      : phase === 'SYNCING'
        ? {
            title: 'Syncing clock',
            detail: 'Refreshing the authoritative draft clock before showing a countdown.',
          }
        : statusCopy;
}

export function getTimerAriaLabel(phase: string, timeLeft: number): string {
  return phase === 'SYNCING'
    ? 'Draft clock is syncing'
    : phase === 'FINALIZING'
      ? 'Draft pick is being finalised'
      : phase === 'OVERDUE'
        ? 'Draft pick is overdue'
        : `Time remaining: ${formatClock(timeLeft)}`;
}
