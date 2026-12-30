import type { Prisma } from '@prisma/client';

import { prisma } from '@/lib/prisma';
import { findActiveSeasonDraft, findActiveSeasonDrafts } from '@/server/draft/activeSeasonDraft';

import { isActivePrismaMembership } from './activeMembership';
import { currentFixtureRoundWhere } from './activeSeason';

/** `acquiredBy` of the players who fill the Bloodsucker's empty spots when its window closes. */
export const BLOODSUCKER_AUTO_FILL_ACQUIRED_BY = 'BLOODSUCKER_AUTO_FILL';

// The Bloodsucker's exclusive free-agency window (Bloodsucker 3/9, #1280; BR-11, E6). The one place
// the window is computed: the transaction guard (`transactionWindow.ts`) and the close-time auto-fill
// (`bloodsuckerAutoFill.ts`) both read it from here. No `server-only` import, so the draft service
// can reach the auto-fill.

const HOUR_MS = 60 * 60 * 1000;
export const BLOODSUCKER_WINDOW_MAX_HOURS = 24;
export const BLOODSUCKER_WINDOW_LOCK_BUFFER_HOURS = 2;
export const BLOODSUCKER_WINDOW_MIN_HOURS = 1;

export interface BloodsuckerWindow {
  opensAt: Date;
  closesAt: Date;
  /** Under an hour was left before round 1 (E6): no exclusive window, auto-fill runs at once. */
  skipped: boolean;
}

/**
 * BR-11: the Bloodsucker's exclusive free-agency window. It opens when the draft completes and
 * closes at the earlier of 24 hours later or 2 hours before round 1's first lock. A window that
 * would be shorter than an hour is skipped, and it then closes the moment it opens.
 */
export function computeBloodsuckerWindow(input: {
  completedAt: Date;
  roundOneFirstLockAt: Date | null;
}): BloodsuckerWindow {
  const opensAt = input.completedAt;
  const byClock = opensAt.getTime() + BLOODSUCKER_WINDOW_MAX_HOURS * HOUR_MS;
  const byLock = input.roundOneFirstLockAt
    ? input.roundOneFirstLockAt.getTime() - BLOODSUCKER_WINDOW_LOCK_BUFFER_HOURS * HOUR_MS
    : byClock;
  const closesAt = Math.min(byClock, byLock);
  if (closesAt - opensAt.getTime() < BLOODSUCKER_WINDOW_MIN_HOURS * HOUR_MS) {
    return { opensAt, closesAt: opensAt, skipped: true };
  }
  return { opensAt, closesAt: new Date(closesAt), skipped: false };
}

type WindowDb = Pick<
  Prisma.TransactionClient,
  'draft' | 'leagueCompetitionRound' | 'leagueCompetitionAudit'
>;

/**
 * E13 (#1355): after the window's close time, free agency stays closed to every other team until
 * the auto-fill has run. The fill is retried by the 5-minute sweep; if it has still not run this
 * long after the close time, free agency opens anyway so a failing fill cannot lock a league.
 */
export const BLOODSUCKER_AUTO_FILL_GRACE_MINUTES = 60;

/**
 * True once the auto-fill has run for this window: its BLOODSUCKER_WINDOW_CLOSED audit row exists.
 * A re-run draft completes later than any earlier close, so only rows since this window opened count.
 */
export async function hasBloodsuckerAutoFillRun(
  db: Pick<Prisma.TransactionClient, 'leagueCompetitionAudit'>,
  leagueId: string,
  window: Pick<BloodsuckerWindow, 'opensAt'>
): Promise<boolean> {
  const closed = await db.leagueCompetitionAudit.findFirst({
    where: autoFillRunWhere(leagueId, window),
    select: { id: true },
  });
  return closed !== null;
}

function autoFillRunWhere(leagueId: string, window: Pick<BloodsuckerWindow, 'opensAt'>) {
  return {
    leagueId,
    eventType: 'BLOODSUCKER_WINDOW_CLOSED',
    createdAt: { gte: window.opensAt },
  } satisfies Prisma.LeagueCompetitionAuditWhereInput;
}

/** Which of the given leagues' auto-fills have run, in one read. */
export async function findBloodsuckerAutoFillRuns(
  db: Pick<Prisma.TransactionClient, 'leagueCompetitionAudit'>,
  windows: readonly { leagueId: string; window: Pick<BloodsuckerWindow, 'opensAt'> }[]
): Promise<Set<string>> {
  if (windows.length === 0) return new Set();
  const closed = await db.leagueCompetitionAudit.findMany({
    where: { OR: windows.map(({ leagueId, window }) => autoFillRunWhere(leagueId, window)) },
    select: { leagueId: true },
  });
  return new Set(closed.map((row) => row.leagueId));
}

export interface LeagueDraftWindowState {
  draftId: string;
  /** The season the draft belongs to: the league's active season when this was read. */
  seasonId: string;
  draftStatus: string;
  /** Every round of the season is final, so its rosters are history. */
  seasonComplete: boolean;
  /** The league's configured display time zone (IANA name). */
  timeZone: string;
  /** Set only in a Bloodsucker league with an active Bloodsucker and a completed draft. */
  bloodsucker: { memberId: string; window: BloodsuckerWindow } | null;
}

const DEFAULT_LEAGUE_TIME_ZONE = 'Australia/Melbourne';

const DRAFT_WINDOW_SELECT = {
  id: true,
  status: true,
  completedAt: true,
  seasonId: true,
  league: {
    select: {
      settings: {
        select: {
          leagueFormat: true,
          competitionRulesVersion: true,
          competitionStatus: true,
          timeZone: true,
          bloodsuckerMember: { select: { id: true, isActive: true, status: true } },
        },
      },
    },
  },
} satisfies Prisma.DraftSelect;

type DraftWindowRow = Prisma.DraftGetPayload<{ select: typeof DRAFT_WINDOW_SELECT }>;

const ROUND_ONE_SELECT = {
  startsAt: true,
  fallbackLockAt: true,
} satisfies Prisma.LeagueCompetitionRoundSelect;

type RoundOneRow = Prisma.LeagueCompetitionRoundGetPayload<{ select: typeof ROUND_ONE_SELECT }>;

/** The completed draft's active Bloodsucker, with when it completed; null outside that format. */
function bloodsuckerDraftOf(draft: DraftWindowRow): { memberId: string; completedAt: Date } | null {
  const settings = draft.league?.settings;
  const member = settings?.bloodsuckerMember;
  if (
    draft.status !== 'COMPLETED' ||
    !draft.completedAt ||
    settings?.leagueFormat !== 'BLOODSUCKER' ||
    !member ||
    !isActivePrismaMembership(member)
  ) {
    return null;
  }
  return { memberId: member.id, completedAt: draft.completedAt };
}

/**
 * Where round 1 of the league's published fixture is, or null when its start does not matter or
 * nothing is published yet, so the window runs its full 24 hours.
 */
function roundOneWhere(leagueId: string, draft: DraftWindowRow) {
  const fixtureVersion = draft.league?.settings?.competitionRulesVersion ?? 0;
  if (!bloodsuckerDraftOf(draft) || fixtureVersion <= 0) return null;
  return {
    ...currentFixtureRoundWhere({ leagueId, seasonId: draft.seasonId, fixtureVersion }),
    round: 1,
  };
}

function toDraftWindowState(
  draft: DraftWindowRow,
  roundOne: RoundOneRow | null
): LeagueDraftWindowState {
  const settings = draft.league?.settings;
  const bloodsucker = bloodsuckerDraftOf(draft);
  return {
    draftId: draft.id,
    seasonId: draft.seasonId,
    draftStatus: draft.status,
    seasonComplete: settings?.competitionStatus === 'COMPLETE',
    timeZone: settings?.timeZone || DEFAULT_LEAGUE_TIME_ZONE,
    bloodsucker: bloodsucker
      ? {
          memberId: bloodsucker.memberId,
          // Round 1's first lock is its first AFL game start.
          window: computeBloodsuckerWindow({
            completedAt: bloodsucker.completedAt,
            roundOneFirstLockAt: roundOne?.startsAt ?? roundOne?.fallbackLockAt ?? null,
          }),
        }
      : null,
  };
}

/** The league's draft status and, for a Bloodsucker league, its exclusive window. */
export async function loadLeagueDraftWindowState(
  leagueId: string,
  db: WindowDb = prisma
): Promise<LeagueDraftWindowState | null> {
  const draft = await findActiveSeasonDraft(db, leagueId, DRAFT_WINDOW_SELECT);
  if (!draft) return null;

  const where = roundOneWhere(leagueId, draft);
  const roundOne = where
    ? await db.leagueCompetitionRound.findFirst({ where, select: ROUND_ONE_SELECT })
    : null;
  return toDraftWindowState(draft, roundOne);
}

/** `loadLeagueDraftWindowState` for several leagues in at most two reads, by league id. */
export async function loadLeagueDraftWindowStates(
  leagueIds: readonly string[],
  db: WindowDb = prisma
): Promise<Map<string, LeagueDraftWindowState>> {
  if (leagueIds.length === 0) return new Map();
  const drafts = await findActiveSeasonDrafts(db, leagueIds, {
    ...DRAFT_WINDOW_SELECT,
    leagueId: true,
  });
  const roundOnes = drafts.flatMap((draft) => roundOneWhere(draft.leagueId, draft) ?? []);
  const rounds =
    roundOnes.length > 0
      ? await db.leagueCompetitionRound.findMany({
          where: { OR: roundOnes },
          select: { ...ROUND_ONE_SELECT, leagueId: true },
        })
      : [];
  const roundOneByLeagueId = new Map(rounds.map((round) => [round.leagueId, round]));
  return new Map(
    drafts.map((draft) => [
      draft.leagueId,
      toDraftWindowState(draft, roundOneByLeagueId.get(draft.leagueId) ?? null),
    ])
  );
}
