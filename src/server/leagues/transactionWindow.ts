// No `server-only` or `next/*` import: the waiver claim store asks this guard, and the browser-test
// fixtures load that store outside Next.js. The HTTP answer is in transactionsClosedResponse.ts.
import { prisma } from '@/lib/prisma';

import {
  BLOODSUCKER_AUTO_FILL_GRACE_MINUTES,
  findBloodsuckerAutoFillRuns,
  hasBloodsuckerAutoFillRun,
  loadLeagueDraftWindowState,
  loadLeagueDraftWindowStates,
  type BloodsuckerWindow,
  type LeagueDraftWindowState,
} from './bloodsuckerWindow';

/**
 * Free-agent adds, drops, waiver claims and trade proposals, accepts or counters open only after the
 * league's draft is COMPLETED. In a Bloodsucker league they then stay closed to everyone but the
 * Bloodsucker until its exclusive window ends (BR-11, BR-12) and the auto-fill of its empty roster
 * spots has run (E13, #1355). They close for everyone once the season is complete. Every transaction
 * route asks this one guard before it writes anything.
 */
export type TransactionWindow =
  | {
      open: true;
      /** The caller is the Bloodsucker inside its exclusive window: waiver holds do not apply. */
      bloodsuckerExclusive?: true;
    }
  | { open: false; code: 'DRAFT_NOT_COMPLETE'; reason: string }
  | { open: false; code: 'SEASON_COMPLETE'; reason: string }
  | { open: false; code: 'BLOODSUCKER_WINDOW_OPEN'; reason: string; closesAt: string }
  | { open: false; code: 'BLOODSUCKER_AUTO_FILL_PENDING'; reason: string };

/** Thrown by a command that re-checks the window under the League lock; answer with `window`. */
export class TransactionsClosedError extends Error {
  constructor(readonly window: Extract<TransactionWindow, { open: false }>) {
    super(window.reason);
    this.name = 'TransactionsClosedError';
  }
}

export const BLOODSUCKER_AUTO_FILL_PENDING_MESSAGE =
  "The Bloodsucker's window has closed and its empty roster spots are being filled. Adds, drops, waiver claims and trades open in a few minutes.";

const DRAFT_NOT_COMPLETE: TransactionWindow = {
  open: false,
  code: 'DRAFT_NOT_COMPLETE',
  reason: 'Adds, waiver claims and trades open once the league draft is complete.',
};

const SEASON_COMPLETE: TransactionWindow = {
  open: false,
  code: 'SEASON_COMPLETE',
  reason: 'This season is over. Adds, drops, waiver claims and trades open again next season.',
};

const DEFAULT_TIME_ZONE = 'Australia/Melbourne';

function formatCloseTime(closesAt: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-AU', {
      timeZone,
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
    }).format(closesAt);
  } catch {
    return new Intl.DateTimeFormat('en-AU', {
      timeZone: DEFAULT_TIME_ZONE,
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
    }).format(closesAt);
  }
}

const AUTO_FILL_PENDING: TransactionWindow = {
  open: false,
  code: 'BLOODSUCKER_AUTO_FILL_PENDING',
  reason: BLOODSUCKER_AUTO_FILL_PENDING_MESSAGE,
};

/** The window for one caller, or the Bloodsucker window whose auto-fill still has to be looked up. */
function resolveWindow(
  state: LeagueDraftWindowState | null | undefined,
  memberId: string | null | undefined,
  now: Date
): TransactionWindow | { autoFillOf: BloodsuckerWindow } {
  if (state?.draftStatus !== 'COMPLETED') return DRAFT_NOT_COMPLETE;
  if (state.seasonComplete) return SEASON_COMPLETE;
  if (!state.bloodsucker) return { open: true };

  const { window } = state.bloodsucker;
  const isBloodsucker = memberId === state.bloodsucker.memberId;
  if (now >= window.closesAt) {
    // E13: closed to every other team between the close time and the auto-fill. Bounded, so a
    // fill that keeps failing cannot lock the league: the sweep reports the failure.
    const graceEndsAt = window.closesAt.getTime() + BLOODSUCKER_AUTO_FILL_GRACE_MINUTES * 60 * 1000;
    return isBloodsucker || now.getTime() >= graceEndsAt ? { open: true } : { autoFillOf: window };
  }
  if (isBloodsucker) return { open: true, bloodsuckerExclusive: true };
  return {
    open: false,
    code: 'BLOODSUCKER_WINDOW_OPEN',
    reason: `The Bloodsucker has first pick of free agents until ${formatCloseTime(window.closesAt, state.timeZone)}. Adds, drops, waiver claims and trades open then.`,
    closesAt: window.closesAt.toISOString(),
  };
}

type WindowDb = Parameters<typeof loadLeagueDraftWindowState>[1];

export async function getTransactionWindow(
  leagueId: string,
  db: WindowDb = prisma,
  /** Who is asking. With no member, a Bloodsucker window is closed to the caller. */
  actor: { memberId?: string | null; now?: Date } = {}
): Promise<TransactionWindow> {
  const state = await loadLeagueDraftWindowState(leagueId, db);
  const window = resolveWindow(state, actor.memberId, actor.now ?? new Date());
  if (!('autoFillOf' in window)) return window;
  return (await hasBloodsuckerAutoFillRun(db, leagueId, window.autoFillOf))
    ? { open: true }
    : AUTO_FILL_PENDING;
}

/** `getTransactionWindow` for several leagues at once, by league id, without a read per league. */
export async function getTransactionWindows(
  callers: readonly { leagueId: string; memberId: string }[],
  db: WindowDb = prisma,
  now: Date = new Date()
): Promise<Map<string, TransactionWindow>> {
  const states = await loadLeagueDraftWindowStates(
    callers.map(({ leagueId }) => leagueId),
    db
  );
  const resolved = callers.map(({ leagueId, memberId }) => ({
    leagueId,
    window: resolveWindow(states.get(leagueId), memberId, now),
  }));
  const filledLeagueIds = await findBloodsuckerAutoFillRuns(
    db,
    resolved.flatMap(({ leagueId, window }) =>
      'autoFillOf' in window ? [{ leagueId, window: window.autoFillOf }] : []
    )
  );
  return new Map(
    resolved.map(({ leagueId, window }) => [
      leagueId,
      !('autoFillOf' in window)
        ? window
        : filledLeagueIds.has(leagueId)
          ? { open: true }
          : AUTO_FILL_PENDING,
    ])
  );
}
