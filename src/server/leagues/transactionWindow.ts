// No `server-only` or `next/*` import: the waiver claim store asks this guard, and the browser-test
// fixtures load that store outside Next.js. The HTTP answer is in transactionsClosedResponse.ts.
import { prisma } from '@/lib/prisma';

import {
  BLOODSUCKER_AUTO_FILL_GRACE_MINUTES,
  hasBloodsuckerAutoFillRun,
  loadLeagueDraftWindowState,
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

export async function getTransactionWindow(
  leagueId: string,
  db: Parameters<typeof loadLeagueDraftWindowState>[1] = prisma,
  /** Who is asking. With no member, a Bloodsucker window is closed to the caller. */
  actor: { memberId?: string | null; now?: Date } = {}
): Promise<TransactionWindow> {
  const state = await loadLeagueDraftWindowState(leagueId, db);
  if (state?.draftStatus !== 'COMPLETED') return DRAFT_NOT_COMPLETE;
  if (state.seasonComplete) return SEASON_COMPLETE;

  const now = actor.now ?? new Date();
  if (!state.bloodsucker) return { open: true };
  const { closesAt } = state.bloodsucker.window;
  if (now >= closesAt) {
    // E13: closed to every other team between the close time and the auto-fill. Bounded, so a
    // fill that keeps failing cannot lock the league: the sweep reports the failure.
    const graceEndsAt = closesAt.getTime() + BLOODSUCKER_AUTO_FILL_GRACE_MINUTES * 60 * 1000;
    if (
      actor.memberId === state.bloodsucker.memberId ||
      now.getTime() >= graceEndsAt ||
      (await hasBloodsuckerAutoFillRun(db, leagueId, state.bloodsucker.window))
    ) {
      return { open: true };
    }
    return {
      open: false,
      code: 'BLOODSUCKER_AUTO_FILL_PENDING',
      reason: BLOODSUCKER_AUTO_FILL_PENDING_MESSAGE,
    };
  }
  if (actor.memberId === state.bloodsucker.memberId) {
    return { open: true, bloodsuckerExclusive: true };
  }
  return {
    open: false,
    code: 'BLOODSUCKER_WINDOW_OPEN',
    reason: `The Bloodsucker has first pick of free agents until ${formatCloseTime(closesAt, state.timeZone)}. Adds, drops, waiver claims and trades open then.`,
    closesAt: closesAt.toISOString(),
  };
}
