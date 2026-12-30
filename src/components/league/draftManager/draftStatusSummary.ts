import { formatLeagueDayAndTime } from '@/lib/leagueTime';
import type { BadgeStyleProps } from '@/components/ui/controlStyles';
import type { DraftOperationalReadiness, DraftReadinessBlocker } from '@/types/draftReadiness';
import type { ExistingDraft } from '../draftManagerHelpers';

export type DraftTabState = 'none' | 'scheduled' | 'live' | 'paused' | 'completed';

export interface DraftStatusSummary {
  state: DraftTabState;
  draftId: string | null;
  badge: string;
  badgeTone: BadgeStyleProps['tone'];
  title: string;
  detail: string;
  /** What stops the draft from starting, less anything the title and detail already say. */
  blockers: DraftReadinessBlocker[];
}

// The draft as last read from the server, or the league's own readiness until that read lands.
function resolveState(
  draft: ExistingDraft | null,
  readiness: DraftOperationalReadiness | null
): DraftTabState {
  if (draft) {
    if (draft.status === 'LIVE') return 'live';
    if (draft.status === 'PAUSED') return 'paused';
    return draft.status === 'COMPLETED' ? 'completed' : 'scheduled';
  }
  if (readiness?.status === 'live' || readiness?.status === 'completed') return readiness.status;
  return readiness?.draftId ? 'scheduled' : 'none';
}

const SAID_BY_THE_SUMMARY = new Set<DraftReadinessBlocker['code']>([
  'draft_room_missing',
  'draft_time_missing',
  'draft_completed',
]);

/** The Draft tab's one account of where the league's draft is up to. */
export function summariseDraft(input: {
  draft: ExistingDraft | null;
  readiness: DraftOperationalReadiness | null;
  isCommissioner: boolean;
  timeZone: string;
  now?: Date;
}): DraftStatusSummary {
  const { draft, readiness, isCommissioner, timeZone } = input;
  const state = resolveState(draft, readiness);
  const startAt = readiness?.scheduledStartAt ?? null;
  const start = startAt ? formatLeagueDayAndTime(startAt, timeZone) : null;
  const startHasPassed = Boolean(
    startAt && new Date(startAt).getTime() <= (input.now ?? new Date()).getTime()
  );
  const summary = {
    state,
    draftId: draft?.id ?? readiness?.draftId ?? null,
    blockers:
      state === 'none' || state === 'scheduled'
        ? (readiness?.blockers ?? []).filter(({ code }) => !SAID_BY_THE_SUMMARY.has(code))
        : [],
  };
  const setNewTime = isCommissioner
    ? 'Set a new one in League settings.'
    : 'Your commissioner needs to set a new one.';

  switch (state) {
    case 'live':
      return {
        ...summary,
        badge: 'Live',
        badgeTone: 'live',
        title: 'The draft is on',
        detail: 'Go to the draft room to make your picks.',
      };
    case 'paused':
      return {
        ...summary,
        badge: 'Paused',
        badgeTone: 'warning',
        title: 'The draft is paused',
        detail: isCommissioner
          ? 'Every pick so far is saved. Resume it from the draft room.'
          : 'Every pick so far is saved. Your commissioner can resume it from the draft room.',
      };
    case 'completed':
      return {
        ...summary,
        badge: 'Completed',
        badgeTone: 'neutral',
        title: 'The draft is done',
        detail: 'Every pick is final and each squad is on its My Team page.',
      };
    case 'scheduled':
      return {
        ...summary,
        badge: start ? 'Scheduled' : 'No start time',
        badgeTone: 'brand',
        title: start ? 'The draft is scheduled' : 'The draft has no start time',
        detail: !start
          ? `The draft room is open. ${isCommissioner ? 'Set a start time in League settings.' : 'Your commissioner has not set a start time yet.'}`
          : startHasPassed
            ? `It was due to start on ${start}. ${isCommissioner ? 'Start it from the draft room, or set a new time in League settings.' : 'Your commissioner can start it from the draft room or set a new time.'}`
            : `It starts on ${start}. The draft room is open now.`,
      };
    case 'none':
      return {
        ...summary,
        badge: 'Not set up',
        badgeTone: 'neutral',
        title: start
          ? startHasPassed
            ? 'The draft needs a new start time'
            : 'The draft needs a second team'
          : isCommissioner
            ? 'Set up the league draft'
            : 'The draft is not set up yet',
        detail: !start
          ? isCommissioner
            ? 'Set the start time, draft order and roster limits.'
            : 'Your commissioner sets the start time and the draft order.'
          : startHasPassed
            ? `The start time was ${start}, before the league had enough teams. ${setNewTime}`
            : `The draft room opens when one joins. The draft starts on ${start}.`,
      };
  }
}
