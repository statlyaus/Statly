import { randomUUID } from 'node:crypto';

import type { Prisma, TeamAction } from '@prisma/client';

import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { isActivePrismaMembership } from '@/server/leagues/activeMembership';
import { findBiteFreeze } from '@/server/leagues/bitePending';
import {
  INTERACTIVE_LEAGUE_LOCK,
  lockLeagueRowOrBusy,
  SCHEDULED_LEAGUE_LOCK,
} from '@/server/leagues/leagueRowLock';
import { inActiveSeason, requireActiveSeasonId } from '@/server/leagues/activeSeason';
import { activeSeasonDraftWhere } from '@/server/draft/activeSeasonDraft';
import { hasMoveTimingExpired } from '@/server/leagues/moveTimingGuard';
import { writeWaiverNotice } from '@/server/leagues/moveNotices';
import { invalidatePendingTradesForPlayers } from '@/server/leagues/pendingTradeInvalidation';
import {
  describeLockedPlayers,
  findPlayersLockedForMove,
  removePlayersFromOpenLineups,
  type LockedPlayer,
  type MoveTiming,
} from '@/server/leagues/playerMoveLock';
import { getTransactionWindow, TransactionsClosedError } from '@/server/leagues/transactionWindow';
import { sendPushesNow } from '@/server/notifications/pushDispatcher';
import { enqueuePushOrSkip, waiverPushKey } from '@/server/notifications/pushOutbox';
import { resolveCanonicalPlayerId } from '@/server/players/playerIdentityService';
import {
  evaluateRosterExchangeCapacity,
  getLeagueRosterCapacity,
  type RosterCapacitySettings,
} from '@/server/rosters/rosterCapacity';
import {
  buildWaiverAliasIndex,
  lookupWaiverAliasIds,
  type WaiverAliasIndex,
} from '@/server/waivers/waiverPlayerIdentity';
import { loadPinnedPriorityMemberId } from '@/server/waivers/pinnedWaiverPriority';
import { publishWaiverOutcome, type WaiverOutcomeType } from '@/server/waivers/waiverActivity';
import { previousWaiverRunAt } from './nextWaiverRun';

export interface WaiverSettings {
  system?: 'FAAB' | 'PRIORITY' | string;
  faabBudget?: number;
  minimumBid?: number;
  waiverPeriodHours?: number;
  /** The Bloodsucker's user id: pinned at waiver priority 1, never moved by a win (BR-15). */
  pinnedUserId?: string;
}

export interface WaiverClaim {
  id: string;
  leagueId: string;
  userId: string;
  teamId: string;
  playerId: string;
  dropPlayerId?: string;
  priority: number;
  waiverPriority?: number;
  status: 'PENDING' | 'SUCCESSFUL' | 'FAILED' | 'CANCELLED' | string;
  createdAt: Date;
  processingAt?: Date;
  processedAt?: Date;
  bidAmount?: number;
  /** Why the run did not award a failed claim. */
  reason?: string;
}

export interface WaiverProcessingResult {
  processed: number;
  results: Array<{ id: string; status: string; reason?: string }>;
  /** Another run holds this league's lease, so this one processed nothing. */
  alreadyRunning?: true;
}

// Prisma's action statuses, in the vocabulary the waivers page and the Firestore projection use.
const CLAIM_DISPLAY_STATUS: Record<string, WaiverClaim['status']> = {
  PROCESSED: 'SUCCESSFUL',
  REJECTED: 'FAILED',
};

// A run that dies keeps the lease only this long before the next run may take it over.
const WAIVER_RUN_LEASE_MS = 15 * 60 * 1000;

interface PriorityEntry {
  userId: string;
  priority: number;
}

interface ClaimStore {
  acquireProcessingLease(leagueId: string): Promise<Date | null>;
  releaseProcessingLease(leagueId: string, startedAt: Date): Promise<void>;
  loadWaiverSettings(leagueId: string): Promise<WaiverSettings>;
  loadPendingClaims(leagueId: string, dueBy?: Date): Promise<WaiverClaim[]>;
  // A claim settles in one transaction: these take the settling transaction and never commit alone.
  claimPending(tx: WaiverSettlementTransaction, claim: WaiverClaim): Promise<Date | null>;
  rejectClaim(
    tx: WaiverSettlementTransaction,
    claim: WaiverClaim,
    isFAAB: boolean,
    reason: string
  ): Promise<void>;
  debitFaabInTransaction(
    tx: WaiverSettlementTransaction,
    claim: WaiverClaim,
    waiverSettings: WaiverSettings
  ): Promise<{ ok: boolean; reason?: string }>;
  completeClaim(
    tx: WaiverSettlementTransaction,
    claim: WaiverClaim,
    isFAAB: boolean
  ): Promise<void>;
  // Runs after the commit, so it cannot change an outcome.
  recordActivity(input: {
    leagueId: string;
    claim: WaiverClaim;
    type: WaiverOutcomeType;
    reason?: string;
  }): Promise<void>;
}

type ClaimSettlement =
  | { status: 'SKIPPED' }
  /** BR-30, E12: the claimant is frozen by the Bloodsucker, so the claim stays PENDING. */
  | { status: 'HELD' }
  /** A round locked or a match started as this claim waited for the League row: nothing written. */
  | { status: 'TIMING_EXPIRED' }
  | { status: 'SUCCESSFUL' }
  | { status: 'FAILED'; reason: string };

export interface SubmitWaiverClaimInput {
  leagueId: string;
  userId: string;
  teamId: string;
  playerId: string;
  dropPlayerId?: string;
  bidAmount?: number;
  waiverSettings: WaiverSettings;
}

/** A coach's change to their own pending claims: who one of them drops, or the order of them all. */
export type PendingClaimChange =
  { claimId: string; dropPlayerId: string | null } | { order: string[] };

export interface CancelWaiverClaimInput {
  leagueId: string;
  claimId: string;
  claim: WaiverClaim;
}

export class WaiverClaimStoreError extends Error {
  constructor(
    readonly code:
      | 'TEAM_NOT_FOUND'
      | 'INSUFFICIENT_FAAB'
      | 'FAAB_BALANCE_UNAVAILABLE'
      | 'CLAIM_NOT_PENDING'
      | 'CLAIMS_CHANGED'
      | 'WAIVERS_RUNNING'
      | 'DROP_NOT_ON_ROSTER'
      | 'ROSTER_FULL'
      | 'DUPLICATE_CLAIM'
      | 'INVALID_BID',
    message: string
  ) {
    super(message);
    this.name = 'WaiverClaimStoreError';
  }
}

type PrismaTransactionClient = Omit<
  typeof prisma,
  '$connect' | '$disconnect' | '$on' | '$transaction' | '$use' | '$extends'
>;

type PrismaLike = Pick<
  typeof prisma,
  '$transaction' | 'league' | 'leagueMember' | 'leagueRosterPlayer' | 'player' | 'teamAction'
>;

type PrismaWaiverStoreDb = Pick<
  typeof prisma,
  | '$transaction'
  | 'league'
  | 'leagueMember'
  | 'leagueRosterPlayer'
  | 'player'
  | 'teamAction'
  | 'waiverPriority'
  | 'pick'
>;

type WaiverSettlementTransaction = Pick<
  PrismaTransactionClient,
  'league' | 'leagueMember' | 'teamAction' | 'waiverPriority'
>;

type CanonicalRosterPlan =
  | {
      status: 'READY';
      memberId: string;
      playerId: string;
      dropPlayerId?: string;
    }
  | { status: 'FAILED'; reason: string };

function parseActionDetails(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object') return raw as Record<string, unknown>;

  try {
    const parsed = JSON.parse(String(raw ?? '{}'));
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function readOptionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

function readOptionalNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function calculateProcessingAt(settings: WaiverSettings): Date {
  const periodHours =
    typeof settings.waiverPeriodHours === 'number' && settings.waiverPeriodHours >= 0
      ? settings.waiverPeriodHours
      : 24;
  return new Date(Date.now() + periodHours * 60 * 60 * 1000);
}

function readWaiverPriority(claim: WaiverClaim): number {
  return typeof claim.waiverPriority === 'number' ? claim.waiverPriority : claim.priority;
}

function buildInitialPriorityEntries(claims: WaiverClaim[]): PriorityEntry[] {
  const priorityByUserId = new Map<string, number>();

  for (const claim of claims) {
    const existingPriority = priorityByUserId.get(claim.userId);
    const claimPriority = readWaiverPriority(claim);

    if (typeof existingPriority !== 'number' || claimPriority < existingPriority) {
      priorityByUserId.set(claim.userId, claimPriority);
    }
  }

  return [...priorityByUserId.entries()]
    .map(([userId, priority]) => ({ userId, priority }))
    .sort((a, b) => a.priority - b.priority);
}

export function sortWaiverClaims(
  claims: WaiverClaim[],
  waiverSettings: WaiverSettings
): WaiverClaim[] {
  const isFAAB = waiverSettings.system === 'FAAB';

  return [...claims].sort((a, b) => {
    if (isFAAB) {
      const bidDiff = (b.bidAmount ?? 0) - (a.bidAmount ?? 0);
      if (bidDiff !== 0) return bidDiff;
    }

    const waiverPriorityDiff = readWaiverPriority(a) - readWaiverPriority(b);
    if (waiverPriorityDiff !== 0) return waiverPriorityDiff;

    const claimPriorityDiff = a.priority - b.priority;
    if (claimPriorityDiff !== 0) return claimPriorityDiff;

    return a.createdAt.getTime() - b.createdAt.getTime();
  });
}

const claimNoLongerPending = () =>
  new WaiverClaimStoreError('CLAIM_NOT_PENDING', 'This claim is no longer pending.');

/**
 * The rolling order after `winningUserId` wins a claim: the winner goes last and everyone below it
 * moves up one. A pinned member (the Bloodsucker, BR-15) sits at 1, so it never moves up, and its
 * own win leaves the order as it is.
 */
export function buildAdvancedWaiverPriorityUpdates(
  entries: PriorityEntry[],
  winningUserId: string,
  pinnedUserId?: string | null
): PriorityEntry[] {
  const sorted = [...entries].sort((a, b) => a.priority - b.priority);
  const winner = sorted.find((entry) => entry.userId === winningUserId);
  if (!winner || winningUserId === pinnedUserId) return sorted;

  const lastPriority = Math.max(...sorted.map((entry) => entry.priority));

  return sorted
    .map((entry) => {
      if (entry.userId === winningUserId) {
        return { userId: entry.userId, priority: lastPriority };
      }

      if (entry.priority > winner.priority) {
        return { userId: entry.userId, priority: entry.priority - 1 };
      }

      return entry;
    })
    .sort((a, b) => a.priority - b.priority);
}

/** Tells the coach how their claim ended, on their phone. It never fails the settlement. */
async function enqueueWaiverPush(
  tx: PrismaTransactionClient,
  claim: WaiverClaim,
  eventType: 'WAIVER_SUCCESSFUL' | 'WAIVER_FAILED'
): Promise<void> {
  const won = eventType === 'WAIVER_SUCCESSFUL';
  await enqueuePushOrSkip(tx, {
    leagueId: claim.leagueId,
    userIds: [claim.userId],
    preferenceKey: 'waiverPush',
    eventKey: waiverPushKey(claim.id),
    eventType,
    title: won ? 'Waiver claim won' : 'Waiver claim missed',
    body: async ({ league }) => {
      const player = await tx.player.findUnique({
        where: { id: claim.playerId },
        select: { name: true },
      });
      const name = player?.name ?? 'a player';
      return won
        ? `You won ${name} on waivers in ${league}.`
        : `Your waiver claim for ${name} in ${league} did not go through.`;
    },
    path: '/waivers',
  });
}

/** The run's latest game-lock check, with the `now` it was read for. */
interface ClaimTiming extends MoveTiming {
  now: Date;
  lockedById: ReadonlyMap<string, LockedPlayer>;
}

export class WaiverProcessingService {
  constructor(
    private readonly db: PrismaLike = prisma,
    private readonly claimStore: ClaimStore = new PrismaWaiverClaimStore()
  ) {}

  /**
   * Settles a league's due claims. `dueBy` is the cut-off for "due" (the scheduled run passes the
   * 6 am run it belongs to, so a retry later that day settles nothing that fell due after 6 am); a
   * manual run leaves it out and uses the current time.
   */
  async processLeague(input: { leagueId: string; dueBy?: Date }): Promise<WaiverProcessingResult> {
    // One run per league: two runs would each load the same pending claims, debit them twice, and
    // could award one player to two members.
    const lease = await this.claimStore.acquireProcessingLease(input.leagueId);
    if (lease === null) return { processed: 0, results: [], alreadyRunning: true };

    try {
      const [waiverSettings, claims] = await Promise.all([
        this.claimStore.loadWaiverSettings(input.leagueId),
        this.claimStore.loadPendingClaims(input.leagueId, input.dueBy),
      ]);

      const result = await this.processClaims({
        leagueId: input.leagueId,
        waiverSettings,
        claims,
      });
      await this.settleEndedDropHolds(input.leagueId);
      await sendPushesNow(result.results.map(({ id }) => waiverPushKey(id)));
      return result;
    } finally {
      await this.claimStore.releaseProcessingLease(input.leagueId, lease);
    }
  }

  /**
   * A dropped player's waiver hold ends at the first run after the drop (loadWaiverOnlyHolds stops
   * counting it then). Mark those rows processed, so PENDING means a hold that is still on.
   */
  private async settleEndedDropHolds(leagueId: string): Promise<void> {
    const now = new Date();
    await this.db.teamAction.updateMany({
      where: {
        leagueId,
        ...inActiveSeason(leagueId),
        actionType: 'DROP_PLAYER',
        status: 'PENDING',
        processingAt: { lte: now },
        createdAt: { lt: previousWaiverRunAt(now) },
      },
      data: { status: 'PROCESSED', processedAt: now },
    });
  }

  async processClaims(input: {
    leagueId: string;
    waiverSettings: WaiverSettings;
    claims: WaiverClaim[];
  }): Promise<WaiverProcessingResult> {
    const remainingClaims = input.claims.filter((claim) => claim.status === 'PENDING');
    let priorityEntries = buildInitialPriorityEntries(remainingClaims);
    const isFAAB = input.waiverSettings.system === 'FAAB';
    const results: WaiverProcessingResult['results'] = [];
    if (remainingClaims.length === 0) return { processed: 0, results };

    // Read once per run, not once per claim inside the League row lock: the active players'
    // identity groups (how an alias finds its roster row) and which claimed or dropped players are
    // locked because their game has started this round (owner decision 2026-11-15). The locks are
    // read again only when a round has locked or a match has started since.
    const [activePlayers, loadedTiming] = await Promise.all([
      this.db.player.findMany({
        where: { active: true },
        select: { id: true, name: true, club: true, position: true },
      }),
      this.loadClaimTiming(input.leagueId, remainingClaims),
    ]);
    let timing = loadedTiming;
    const aliasIndex = buildWaiverAliasIndex(activePlayers);

    while (remainingClaims.length > 0) {
      const priorityByUserId = new Map(
        priorityEntries.map((entry) => [entry.userId, entry.priority])
      );
      const sortedClaims = sortWaiverClaims(
        remainingClaims.map((claim) => ({
          ...claim,
          waiverPriority: priorityByUserId.get(claim.userId) ?? readWaiverPriority(claim),
        })),
        input.waiverSettings
      );
      const claim = sortedClaims[0];
      if (!claim) break;

      const remainingIndex = remainingClaims.findIndex((item) => item.id === claim.id);
      if (remainingIndex >= 0) {
        remainingClaims.splice(remainingIndex, 1);
      }

      // A rethrown error leaves this claim PENDING and ends the run: a later claim must not be
      // settled ahead of one whose outcome is unknown.
      // A claimed player whose game has started this round stays a pending claim until it ends.
      if (timing.lockedById.has(claim.playerId)) {
        logger.info("Held a waiver claim: the player's game has started this round", {
          leagueId: input.leagueId,
          claimId: claim.id,
        });
        continue;
      }
      const lockedDrop = claim.dropPlayerId ? timing.lockedById.get(claim.dropPlayerId) : undefined;
      const dropLockedReason = lockedDrop ? describeLockedPlayers([lockedDrop]) : undefined;
      const settlement = await this.settleClaim(
        input.leagueId,
        claim,
        input.waiverSettings,
        isFAAB,
        aliasIndex,
        timing,
        dropLockedReason
      );
      if (settlement.status === 'TIMING_EXPIRED') {
        // The claim keeps its turn: it goes back, still PENDING, and is judged on fresh timing
        // before any later claim. Each pass moves on to a later time, so this ends.
        remainingClaims.splice(Math.max(remainingIndex, 0), 0, claim);
        timing = await this.loadClaimTiming(input.leagueId, remainingClaims);
        continue;
      }
      if (settlement.status === 'HELD') {
        logger.info('Held a waiver claim while the Bloodsucker freeze is on its team', {
          leagueId: input.leagueId,
          claimId: claim.id,
        });
        continue;
      }
      if (settlement.status === 'SKIPPED') {
        logger.info('Skipped a waiver claim another run already settled', {
          leagueId: input.leagueId,
          claimId: claim.id,
        });
        continue;
      }

      if (settlement.status === 'FAILED') {
        await this.claimStore.recordActivity({
          leagueId: input.leagueId,
          claim,
          type: 'waiver-failed',
          reason: settlement.reason,
        });
        results.push({ id: claim.id, status: 'FAILED', reason: settlement.reason });
        continue;
      }

      await this.claimStore.recordActivity({
        leagueId: input.leagueId,
        claim,
        type: 'waiver-successful',
      });
      priorityEntries = buildAdvancedWaiverPriorityUpdates(
        priorityEntries,
        claim.userId,
        input.waiverSettings.pinnedUserId
      );

      results.push({ id: claim.id, status: 'SUCCESSFUL' });
    }

    return { processed: results.length, results };
  }

  /**
   * Which players of these claims are locked now. Read before a settling transaction, never in one.
   * Unreadable timing ends the run; every claim not yet settled stays PENDING for the next run.
   */
  private async loadClaimTiming(
    leagueId: string,
    claims: readonly WaiverClaim[]
  ): Promise<ClaimTiming> {
    const now = new Date();
    const lock = await findPlayersLockedForMove({
      leagueId,
      playerIds: claims.flatMap((claim) =>
        claim.dropPlayerId ? [claim.playerId, claim.dropPlayerId] : [claim.playerId]
      ),
      now,
    });
    if (!lock.ok) throw new Error(lock.error);
    return {
      now,
      earlierRounds: lock.earlierRounds,
      validUntil: lock.validUntil,
      lockedById: new Map(lock.lockedPlayers.map((player) => [player.playerId, player])),
    };
  }

  /**
   * Settles one claim in one transaction: the claim's status, the roster check, the FAAB debit, the
   * roster change, the pending-bid release and the priority advance commit together or not at all,
   * so a run that dies part way leaves the claim PENDING for the next run to settle once.
   */
  private async settleClaim(
    leagueId: string,
    claim: WaiverClaim,
    waiverSettings: WaiverSettings,
    isFAAB: boolean,
    aliasIndex: WaiverAliasIndex,
    timing: ClaimTiming,
    dropLockedReason?: string
  ): Promise<ClaimSettlement> {
    return this.db.$transaction(async (tx: PrismaTransactionClient): Promise<ClaimSettlement> => {
      // Serialises the settlement with every other League-row writer (a bite, the Bloodsucker
      // window close), so the ownership read below is still true when the roster change commits.
      // Round scoring can hold the row for 30 seconds, so the wait is bounded and the transaction
      // outlasts it; a league still busy throws LeagueBusyError and the claim stays PENDING.
      await lockLeagueRowOrBusy(tx, leagueId, SCHEDULED_LEAGUE_LOCK.waitMs);
      if (hasMoveTimingExpired(timing)) return { status: 'TIMING_EXPIRED' };
      // BR-30, E12: a frozen team neither adds nor drops, so every claim of its waits.
      if (await findBiteFreeze(tx, leagueId, claim.teamId)) return { status: 'HELD' };
      if (!(await this.claimStore.claimPending(tx, claim))) return { status: 'SKIPPED' };

      const reject = async (reason: string): Promise<ClaimSettlement> => {
        await this.claimStore.rejectClaim(tx, claim, isFAAB, reason);
        await writeWaiverNotice(tx, claim.id);
        await enqueueWaiverPush(tx, claim, 'WAIVER_FAILED');
        return { status: 'FAILED', reason };
      };

      // A drop player whose game has started this round cannot leave the roster until it ends.
      if (dropLockedReason) return reject(dropLockedReason);

      // The roster check runs before the debit, so a claim that cannot be awarded is never charged.
      const plan = await this.buildCanonicalRosterPlan(tx, leagueId, claim, aliasIndex);
      if (plan.status === 'FAILED') return reject(plan.reason);

      if (isFAAB) {
        const debit = await this.claimStore.debitFaabInTransaction(tx, claim, waiverSettings);
        if (!debit.ok) return reject(debit.reason ?? 'FAAB balance unavailable');
      }

      await this.applyCanonicalRosterPlan(tx, leagueId, claim, plan, waiverSettings, timing);
      await this.claimStore.completeClaim(tx, claim, isFAAB);
      await writeWaiverNotice(tx, claim.id);
      await enqueueWaiverPush(tx, claim, 'WAIVER_SUCCESSFUL');
      return { status: 'SUCCESSFUL' };
    }, SCHEDULED_LEAGUE_LOCK.transaction);
  }

  private async applyCanonicalRosterPlan(
    tx: PrismaTransactionClient,
    leagueId: string,
    claim: WaiverClaim,
    plan: Extract<CanonicalRosterPlan, { status: 'READY' }>,
    waiverSettings: WaiverSettings,
    timing: ClaimTiming
  ): Promise<void> {
    if (plan.dropPlayerId) {
      const dropped = await tx.leagueRosterPlayer.deleteMany({
        where: { leagueId, memberId: plan.memberId, playerId: plan.dropPlayerId },
      });
      // The plan read this row in this transaction; a miss means a writer outside the League lock
      // moved it. Throwing rolls the claim back to PENDING for the next run to judge again.
      if (dropped.count !== 1) {
        throw new Error(`Waiver drop player ${plan.dropPlayerId} left the roster mid-settlement`);
      }
      await removePlayersFromOpenLineups(tx, {
        leagueId,
        memberId: plan.memberId,
        playerIds: [plan.dropPlayerId],
        earlierRounds: timing.earlierRounds,
        now: timing.now,
      });
      const seasonId = await requireActiveSeasonId(tx, leagueId);
      // An offer holding the dropped player can no longer complete.
      await invalidatePendingTradesForPlayers(tx, {
        leagueId,
        seasonId,
        playerIds: [plan.dropPlayerId],
        reasonCode: 'ROSTER_CHANGED',
        now: new Date(),
      });
      await tx.teamAction.create({
        data: {
          leagueId,
          seasonId,
          memberId: plan.memberId,
          actionType: 'DROP_PLAYER',
          status: 'PENDING',
          details: {
            playerId: plan.dropPlayerId,
            source: 'drop-to-waivers',
            waiverClaimId: claim.id,
          },
          processingAt: calculateProcessingAt(waiverSettings),
        },
        select: { id: true },
      });
    }

    // A create, never an upsert: a player another member owns is refused by the unique key, not
    // taken from them.
    await tx.leagueRosterPlayer.create({
      data: {
        leagueId,
        memberId: plan.memberId,
        playerId: plan.playerId,
        acquiredBy: 'WAIVER',
        acquiredAt: new Date(),
      },
    });
  }

  private async buildCanonicalRosterPlan(
    tx: PrismaTransactionClient,
    leagueId: string,
    claim: WaiverClaim,
    aliasIndex: WaiverAliasIndex
  ): Promise<CanonicalRosterPlan> {
    const league = await tx.league.findUnique({
      where: { id: leagueId },
      select: { settings: { select: { rosterSize: true, benchSize: true } } },
    });

    if (!league) {
      return { status: 'FAILED', reason: 'League not found' };
    }

    const member = await tx.leagueMember.findFirst({
      where: {
        leagueId,
        OR: [{ id: claim.teamId }, { userId: claim.userId }],
      },
      select: { id: true, isActive: true, status: true },
    });

    if (!member) {
      return { status: 'FAILED', reason: 'Roster not found' };
    }

    // A removed member's pending claims are rejected, which releases the reserved bid.
    if (!isActivePrismaMembership(member)) {
      return { status: 'FAILED', reason: 'Team no longer active' };
    }

    const memberId = member.id;
    const resolvedPlayerId = await resolveCanonicalPlayerId(claim.playerId, undefined, tx);
    if (!resolvedPlayerId) {
      return { status: 'FAILED', reason: 'Player not found' };
    }
    const groupAliasIds = lookupWaiverAliasIds(aliasIndex, [claim.playerId, resolvedPlayerId]);
    if (groupAliasIds.length === 0) {
      return { status: 'FAILED', reason: 'Player not found' };
    }

    const playerAliasIds = [...new Set([claim.playerId, resolvedPlayerId, ...groupAliasIds])];
    const canonicalPlayerId = resolvedPlayerId;
    const existingOwnership = await tx.leagueRosterPlayer.findFirst({
      where: { leagueId, playerId: { in: playerAliasIds } },
      select: { playerId: true, memberId: true },
    });

    if (existingOwnership) {
      return { status: 'FAILED', reason: 'Player already owned' };
    }

    const rosterFit = await checkClaimFitsRoster(tx, {
      leagueId,
      memberId,
      dropPlayerId: claim.dropPlayerId,
      aliasIndex,
      settings: league.settings,
    });
    if (!rosterFit.ok) {
      return { status: 'FAILED', reason: rosterFit.reason };
    }
    // The stored id is what the drop deletes, so it must be the row that actually exists.
    const storedDropPlayerId = rosterFit.dropRosterPlayerId;

    return {
      status: 'READY',
      memberId,
      playerId: canonicalPlayerId,
      ...(storedDropPlayerId ? { dropPlayerId: storedDropPlayerId } : {}),
    };
  }
}

type ClaimRosterDb = Pick<PrismaTransactionClient, 'leagueRosterPlayer' | 'player'> &
  Partial<Pick<PrismaTransactionClient, 'playerExternalIdentity'>>;

export type ClaimRosterFit =
  | { ok: true; dropRosterPlayerId?: string }
  | { ok: false; reason: 'Drop player not on roster' | 'Roster limit reached' };

/**
 * Whether a claim fits the member's roster: the drop player must be on it, and the roster after the
 * exchange must fit rosterSize + benchSize, the capacity the draft fills. Submit and settlement both
 * ask; settlement asks again because the roster can change while a claim waits. A roster is one set
 * of league-scoped rows per member, so the league and member scope every read.
 */
export async function checkClaimFitsRoster(
  db: ClaimRosterDb,
  input: {
    leagueId: string;
    memberId: string;
    dropPlayerId?: string;
    aliasIndex: WaiverAliasIndex;
    settings: RosterCapacitySettings;
  }
): Promise<ClaimRosterFit> {
  const { leagueId, memberId, dropPlayerId } = input;
  let dropRosterPlayerId: string | undefined;
  if (dropPlayerId) {
    const found = await findDropRosterPlayerId(
      db,
      leagueId,
      memberId,
      dropPlayerId,
      input.aliasIndex
    );
    if (!found) return { ok: false, reason: 'Drop player not on roster' };
    dropRosterPlayerId = found;
  }

  const currentCount = await db.leagueRosterPlayer.count({ where: { leagueId, memberId } });
  const capacity = evaluateRosterExchangeCapacity({
    currentCount,
    outgoingCount: dropRosterPlayerId ? 1 : 0,
    incomingCount: 1,
    capacity: getLeagueRosterCapacity(input.settings),
  });
  if (!capacity.isAllowed) return { ok: false, reason: 'Roster limit reached' };
  return { ok: true, ...(dropRosterPlayerId ? { dropRosterPlayerId } : {}) };
}

/** The member's roster row for the drop player, matched by every alias since rows can hold one. */
async function findDropRosterPlayerId(
  db: ClaimRosterDb,
  leagueId: string,
  memberId: string,
  dropPlayerId: string,
  aliasIndex: WaiverAliasIndex
): Promise<string | null> {
  const canonicalDropPlayerId =
    (await resolveCanonicalPlayerId(dropPlayerId, undefined, db)) ?? dropPlayerId;
  const dropAliasIds = [
    ...new Set([
      dropPlayerId,
      canonicalDropPlayerId,
      ...lookupWaiverAliasIds(aliasIndex, [dropPlayerId, canonicalDropPlayerId]),
    ]),
  ];
  const dropOwnership = await db.leagueRosterPlayer.findFirst({
    where: { leagueId, memberId, playerId: { in: dropAliasIds } },
    select: { playerId: true },
  });
  return dropOwnership?.playerId ?? null;
}

type WaiverActionRow = Pick<
  TeamAction,
  'id' | 'leagueId' | 'memberId' | 'details' | 'status' | 'processingAt' | 'createdAt'
> &
  Partial<Pick<TeamAction, 'processedAt'>>;

interface WaiverPriorityRow {
  memberId: string;
  priority: number;
  remainingFAAB?: number | null;
  pendingBidTotal?: number | null;
}

interface WaiverPriorityEntry extends PriorityEntry {
  memberId: string;
}

type PrismaWaiverStoreTransaction = Omit<PrismaWaiverStoreDb, '$transaction'>;

/**
 * Canonical waiver claim store.
 *
 * Prisma `TeamAction` rows and the `WaiverPriority` model own waiver claims and priority state.
 */
export class PrismaWaiverClaimStore implements ClaimStore {
  constructor(private readonly db: PrismaWaiverStoreDb = prisma) {}

  // Taken only when no run holds the lease or its holder has gone stale; returns this run's token.
  async acquireProcessingLease(leagueId: string): Promise<Date | null> {
    const startedAt = new Date();
    const { count } = await this.db.league.updateMany({
      where: {
        id: leagueId,
        OR: [
          { waiverRunStartedAt: null },
          { waiverRunStartedAt: { lt: new Date(startedAt.getTime() - WAIVER_RUN_LEASE_MS) } },
        ],
      },
      data: { waiverRunStartedAt: startedAt },
    });
    return count === 1 ? startedAt : null;
  }

  // Cleared only while it still holds this run's token, so a run that outlived its lease cannot
  // release the run that took over.
  async releaseProcessingLease(leagueId: string, startedAt: Date): Promise<void> {
    await this.db.league.updateMany({
      where: { id: leagueId, waiverRunStartedAt: startedAt },
      data: { waiverRunStartedAt: null },
    });
  }

  // Prisma owns waiver settings: a FAAB budget means FAAB, otherwise the league uses rolling priority
  // order. The minimum bid and waiver period keep their defaults.
  async loadWaiverSettings(leagueId: string): Promise<WaiverSettings> {
    const league = await this.db.league.findUnique({
      where: { id: leagueId },
      select: { settings: { select: { faabBudget: true } } },
    });
    const faabBudget = league?.settings.faabBudget ?? undefined;
    const pinnedMemberId = await loadPinnedPriorityMemberId(this.db, leagueId);
    const pinnedUserId = pinnedMemberId
      ? (
          await this.db.leagueMember.findFirst({
            where: { leagueId, id: pinnedMemberId },
            select: { userId: true },
          })
        )?.userId
      : undefined;

    return {
      ...(pinnedUserId ? { pinnedUserId } : {}),
      system: faabBudget !== undefined ? 'FAAB' : 'PRIORITY',
      faabBudget,
    };
  }

  // Claims whose waiver period has ended, plus every other pending claim on the same player: claims on
  // one player compete at one run by priority or bid, whenever each was submitted. Without this, a
  // claim made a few hours earlier is due a run earlier and wins outright.
  async loadPendingClaims(leagueId: string, now = new Date()): Promise<WaiverClaim[]> {
    const actions = await this.db.teamAction.findMany({
      where: {
        leagueId,
        ...inActiveSeason(leagueId),
        actionType: 'WAIVER_CLAIM',
        status: 'PENDING',
      },
      orderBy: [{ processingAt: 'asc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        leagueId: true,
        memberId: true,
        details: true,
        status: true,
        processingAt: true,
        createdAt: true,
      },
    });

    const claims = await this.mapActionsToClaims(leagueId, actions);
    const isDue = (claim: WaiverClaim) =>
      !claim.processingAt || claim.processingAt.getTime() <= now.getTime();
    const contestedPlayerIds = new Set(claims.filter(isDue).map((claim) => claim.playerId));
    // A claim made after the cut-off waits for the next run, so a later retry tick settles exactly the
    // claims its 6 am run would have.
    return claims.filter(
      (claim) =>
        contestedPlayerIds.has(claim.playerId) && claim.createdAt.getTime() <= now.getTime()
    );
  }

  // A member's most recent claims, newest first, with statuses in the words the waivers page uses.
  async loadMemberClaims(leagueId: string, memberId: string): Promise<WaiverClaim[]> {
    const actions = await this.db.teamAction.findMany({
      where: { leagueId, ...inActiveSeason(leagueId), memberId, actionType: 'WAIVER_CLAIM' },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        leagueId: true,
        memberId: true,
        details: true,
        status: true,
        processingAt: true,
        processedAt: true,
        createdAt: true,
      },
    });

    return (await this.mapActionsToClaims(leagueId, actions)).map((claim) => ({
      ...claim,
      status: CLAIM_DISPLAY_STATUS[claim.status] ?? claim.status,
    }));
  }

  // The member's balance; a balance no claim has touched yet is the league budget, as debiting uses.
  async loadRemainingFaab(
    leagueId: string,
    memberId: string,
    waiverSettings: WaiverSettings
  ): Promise<number | undefined> {
    if (waiverSettings.system !== 'FAAB') return undefined;
    const [priority] = await this.loadPriorityRows(this.db, leagueId, memberId);
    return priority?.remainingFAAB ?? waiverSettings.faabBudget;
  }

  async loadMemberWaiverPriority(leagueId: string, memberId: string): Promise<number | undefined> {
    const [priority] = await this.loadPriorityRows(this.db, leagueId, memberId);
    return typeof priority?.priority === 'number' ? priority.priority : undefined;
  }

  async loadClaim(leagueId: string, claimId: string): Promise<WaiverClaim | null> {
    const action = await this.db.teamAction.findFirst({
      where: {
        id: claimId,
        leagueId,
        ...inActiveSeason(leagueId),
        actionType: 'WAIVER_CLAIM',
      },
      select: {
        id: true,
        leagueId: true,
        memberId: true,
        details: true,
        status: true,
        processingAt: true,
        createdAt: true,
      },
    });

    if (!action) return null;
    const [claim] = await this.mapActionsToClaims(leagueId, [action]);
    return claim ?? null;
  }

  // Refused up front so a manager is not told a day later; settlement checks again.
  private async assertClaimFitsRoster(
    tx: PrismaWaiverStoreTransaction,
    input: Pick<SubmitWaiverClaimInput, 'leagueId' | 'dropPlayerId'>,
    memberId: string
  ): Promise<void> {
    const [league, activePlayers] = await Promise.all([
      tx.league.findUnique({
        where: { id: input.leagueId },
        select: { settings: { select: { rosterSize: true, benchSize: true } } },
      }),
      input.dropPlayerId
        ? tx.player.findMany({
            where: { active: true },
            select: { id: true, name: true, club: true, position: true },
          })
        : Promise.resolve([]),
    ]);
    if (!league?.settings) throw new WaiverClaimStoreError('TEAM_NOT_FOUND', 'Team not found');

    const fit = await checkClaimFitsRoster(tx, {
      leagueId: input.leagueId,
      memberId,
      dropPlayerId: input.dropPlayerId,
      aliasIndex: buildWaiverAliasIndex(activePlayers),
      settings: league.settings,
    });
    if (!fit.ok) {
      throw fit.reason === 'Roster limit reached'
        ? new WaiverClaimStoreError('ROSTER_FULL', 'Your roster is full: choose a player to drop')
        : new WaiverClaimStoreError(
            'DROP_NOT_ON_ROSTER',
            'The player you chose to drop is not on your roster'
          );
    }
  }

  async submitClaim(input: SubmitWaiverClaimInput): Promise<{ id: string; processingAt: Date }> {
    if (
      input.bidAmount !== undefined &&
      (!Number.isInteger(input.bidAmount) || input.bidAmount < 0)
    ) {
      throw new WaiverClaimStoreError('INVALID_BID', 'Bid must be a whole number');
    }

    const member = await this.db.leagueMember.findFirst({
      where: {
        id: input.teamId,
        leagueId: input.leagueId,
        userId: input.userId,
      },
      select: { id: true, userId: true, isActive: true, status: true },
    });

    if (!member || !isActivePrismaMembership(member)) {
      throw new WaiverClaimStoreError('TEAM_NOT_FOUND', 'Team not found');
    }

    const processingAt = calculateProcessingAt(input.waiverSettings);
    const details = {
      playerId: input.playerId,
      source: 'league-waivers-v2',
      ...(input.dropPlayerId ? { dropPlayerId: input.dropPlayerId } : {}),
      ...(typeof input.bidAmount === 'number' ? { bidAmount: input.bidAmount } : {}),
    };

    const action = await this.db.$transaction(async (tx) => {
      // The League row first, as every other League-row writer takes it, then the window again: the
      // owner may have started the next season since the route checked. The rollover takes the same
      // lock, so a claim either commits before it and is closed by it, or is refused here.
      await lockLeagueRowOrBusy(tx, input.leagueId, INTERACTIVE_LEAGUE_LOCK.waitMs);
      const window = await getTransactionWindow(input.leagueId, tx, { memberId: member.id });
      if (!window.open) throw new TransactionsClosedError(window);
      const seasonId = await requireActiveSeasonId(tx, input.leagueId);
      await this.assertClaimFitsRoster(tx, input, member.id);
      await this.ensureLeaguePriorityRows(tx, input.leagueId, seasonId, input.waiverSettings);

      // Both paths write the member's priority row. That row lock serialises this member's submits,
      // so the duplicate check below sees a racing claim for the same player once it commits.
      if (input.waiverSettings.system === 'FAAB' && typeof input.bidAmount === 'number') {
        await this.reservePendingBid(tx, {
          leagueId: input.leagueId,
          memberId: member.id,
          bidAmount: input.bidAmount,
          waiverSettings: input.waiverSettings,
        });
      } else {
        await tx.waiverPriority.updateMany({
          where: {
            leagueId: input.leagueId,
            ...inActiveSeason(input.leagueId),
            memberId: member.id,
          },
          data: { pendingBidTotal: { increment: 0 } },
        });
      }

      const pending = (await this.loadOwnPendingClaims(tx, input.leagueId, member.id)).map(
        (claim) => claim.details
      );
      if (pending.some((claim) => claim.playerId === input.playerId)) {
        throw new WaiverClaimStoreError(
          'DUPLICATE_CLAIM',
          'You already have a pending claim for this player'
        );
      }

      return tx.teamAction.create({
        data: {
          leagueId: input.leagueId,
          seasonId,
          memberId: member.id,
          actionType: 'WAIVER_CLAIM',
          status: 'PENDING',
          // Behind the claims already waiting; the coach can move it up.
          details: {
            ...details,
            priority: Math.max(0, ...pending.map((claim) => Number(claim.priority) || 0)) + 1,
          },
          processingAt,
        },
        select: { id: true },
      });
    }, INTERACTIVE_LEAGUE_LOCK.transaction);

    return { id: action.id, processingAt };
  }

  private async loadOwnPendingClaims(
    tx: PrismaWaiverStoreTransaction,
    leagueId: string,
    memberId: string
  ) {
    const actions = await tx.teamAction.findMany({
      where: {
        leagueId,
        ...inActiveSeason(leagueId),
        memberId,
        actionType: 'WAIVER_CLAIM',
        status: 'PENDING',
      },
      select: { id: true, details: true },
    });
    // A row with no player never reaches the coach's list, so it is not theirs to order.
    return actions
      .map(({ id, details }) => ({ id, details: parseActionDetails(details) as Prisma.JsonObject }))
      .filter((claim) => readOptionalString(claim.details.playerId));
  }

  /**
   * Changes who a pending claim drops, or the order the coach's claims are taken in. The claim keeps
   * its bid and the run that decides it. Refused while a run is settling the league: it loaded the
   * claims as they were, and the League row lock keeps the next run waiting for this change.
   */
  async updatePendingClaims(input: {
    leagueId: string;
    memberId: string;
    change: PendingClaimChange;
  }): Promise<void> {
    const { leagueId, memberId, change } = input;
    await this.db.$transaction(async (tx) => {
      await lockLeagueRowOrBusy(tx, leagueId, INTERACTIVE_LEAGUE_LOCK.waitMs);
      const league = await tx.league.findUnique({
        where: { id: leagueId },
        select: { waiverRunStartedAt: true },
      });
      const runStartedAt = league?.waiverRunStartedAt?.getTime() ?? 0;
      if (runStartedAt >= Date.now() - WAIVER_RUN_LEASE_MS) {
        throw new WaiverClaimStoreError(
          'WAIVERS_RUNNING',
          'Waivers are being decided now. Try again in a minute.'
        );
      }

      const pending = await this.loadOwnPendingClaims(tx, leagueId, memberId);
      const detailsById = new Map(pending.map((claim) => [claim.id, claim.details]));
      const changes: Array<[string, Prisma.JsonObject]> = [];
      if ('order' in change) {
        const sameClaims =
          change.order.length === pending.length &&
          new Set(change.order).size === pending.length &&
          change.order.every((id) => detailsById.has(id));
        if (!sameClaims) {
          throw new WaiverClaimStoreError(
            'CLAIMS_CHANGED',
            'Your pending claims have changed. Check them and try again.'
          );
        }
        change.order.forEach((id, index) =>
          changes.push([id, { ...detailsById.get(id), priority: index + 1 }])
        );
      } else {
        const details = detailsById.get(change.claimId);
        if (!details) throw claimNoLongerPending();
        const dropPlayerId = change.dropPlayerId ?? undefined;
        await this.assertClaimFitsRoster(tx, { leagueId, dropPlayerId }, memberId);
        const { dropPlayerId: _replaced, ...kept } = details;
        changes.push([change.claimId, { ...kept, ...(dropPlayerId ? { dropPlayerId } : {}) }]);
      }

      for (const [id, details] of changes) {
        // A cancel takes no League lock, so the write checks the claim is still waiting.
        const { count } = await tx.teamAction.updateMany({
          where: { id, status: 'PENDING' },
          data: { details },
        });
        if (count !== 1) throw claimNoLongerPending();
      }
    }, INTERACTIVE_LEAGUE_LOCK.transaction);
  }

  // Takes the claim inside the settling transaction. The status is provisional until the commit
  // (`rejectClaim` overwrites it), and the row lock makes a second run's attempt wait, then skip. A
  // claim of a season that has ended since the run loaded it is skipped too.
  async claimPending(tx: WaiverSettlementTransaction, claim: WaiverClaim): Promise<Date | null> {
    const processedAt = new Date();
    const { count } = await tx.teamAction.updateMany({
      where: { id: claim.id, ...inActiveSeason(claim.leagueId), status: 'PENDING' },
      data: { status: 'PROCESSED', processedAt },
    });
    return count === 1 ? processedAt : null;
  }

  // The reason is kept with the claim, so its owner still reads it when the Activity post, written
  // after the commit, never arrives. `claimPending` holds the row, so nothing else changes details.
  async rejectClaim(
    tx: WaiverSettlementTransaction,
    claim: WaiverClaim,
    isFAAB: boolean,
    reason: string
  ): Promise<void> {
    if (isFAAB) await this.releasePendingBid(tx, claim);
    const stored = await tx.teamAction.findUniqueOrThrow({
      where: { id: claim.id },
      select: { details: true },
    });
    await tx.teamAction.update({
      where: { id: claim.id },
      data: {
        status: 'REJECTED',
        details: {
          ...(parseActionDetails(stored.details) as Prisma.JsonObject),
          failureReason: reason,
        },
      },
    });
  }

  async completeClaim(
    tx: WaiverSettlementTransaction,
    claim: WaiverClaim,
    isFAAB: boolean
  ): Promise<void> {
    if (isFAAB) await this.releasePendingBid(tx, claim);
    await this.advancePriorityRows(tx, claim.leagueId, claim.userId);
  }

  async cancelPendingClaim(input: CancelWaiverClaimInput): Promise<void> {
    const cancelledAt = new Date();
    await this.db.$transaction(async (tx) => {
      // The route read the claim as pending, but the run may have settled it since. Guard the write
      // itself, as settlement does, so a settled claim is neither re-marked nor its bid released again.
      const { count } = await tx.teamAction.updateMany({
        where: { id: input.claimId, leagueId: input.leagueId, status: 'PENDING' },
        data: { status: 'CANCELLED', processedAt: cancelledAt },
      });
      if (count !== 1) {
        throw new WaiverClaimStoreError(
          'CLAIM_NOT_PENDING',
          'Only pending claims can be cancelled'
        );
      }

      if (typeof input.claim.bidAmount === 'number' && input.claim.bidAmount > 0) {
        await this.releasePendingBid(tx, input.claim);
      }
    });
  }

  async recordActivity(input: {
    leagueId: string;
    claim: WaiverClaim;
    type: WaiverOutcomeType;
    reason?: string;
  }): Promise<void> {
    try {
      await publishWaiverOutcome(input);
    } catch (error) {
      // The activity feed must never fail waiver processing.
      logger.warn('Failed to publish waiver activity', {
        leagueId: input.leagueId,
        claimId: input.claim.id,
        type: input.type,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  async debitFaabInTransaction(
    tx: WaiverSettlementTransaction,
    claim: WaiverClaim,
    waiverSettings: WaiverSettings
  ): Promise<{ ok: boolean; reason?: string }> {
    if (waiverSettings.system !== 'FAAB' || typeof claim.bidAmount !== 'number') {
      return { ok: true };
    }

    const bid = claim.bidAmount;
    const member = {
      leagueId: claim.leagueId,
      ...inActiveSeason(claim.leagueId),
      memberId: claim.teamId,
    };
    // An unset balance starts at the league budget. Guarded on null, so a concurrent writer that
    // already set it is left alone.
    if (typeof waiverSettings.faabBudget === 'number') {
      await tx.waiverPriority.updateMany({
        where: { ...member, remainingFAAB: null },
        data: { remainingFAAB: waiverSettings.faabBudget },
      });
    }

    // A decrement guarded by the balance, never a balance read earlier and written back: a
    // concurrent debit re-checks the guard against the committed balance after the row lock.
    const { count } = await tx.waiverPriority.updateMany({
      where: { ...member, remainingFAAB: { gte: bid } },
      data: { remainingFAAB: { decrement: bid } },
    });
    if (count === 1) return { ok: true };

    const [priority] = await this.loadPriorityRows(tx, claim.leagueId, claim.teamId);
    return typeof priority?.remainingFAAB === 'number'
      ? { ok: false, reason: 'Insufficient FAAB' }
      : { ok: false, reason: 'FAAB balance unavailable' };
  }

  private async advancePriorityRows(
    db: Pick<PrismaWaiverStoreDb, 'league' | 'leagueMember' | 'waiverPriority'>,
    leagueId: string,
    userId: string
  ): Promise<void> {
    const [members, pinnedMemberId] = await Promise.all([
      db.leagueMember.findMany({
        where: { leagueId },
        select: { id: true, userId: true },
      }),
      loadPinnedPriorityMemberId(db, leagueId),
    ]);
    const userIdByMemberId = new Map(members.map((member) => [member.id, member.userId]));
    const memberIdByUserId = new Map(members.map((member) => [member.userId, member.id]));
    const entries: WaiverPriorityEntry[] = (await this.loadPriorityRows(db, leagueId))
      .map((row) => {
        const rowUserId = userIdByMemberId.get(row.memberId);
        if (!rowUserId) return null;
        return { memberId: row.memberId, userId: rowUserId, priority: row.priority };
      })
      .filter((row): row is WaiverPriorityEntry => row !== null);

    const updates = buildAdvancedWaiverPriorityUpdates(
      entries,
      userId,
      pinnedMemberId ? userIdByMemberId.get(pinnedMemberId) : null
    );
    for (const update of updates) {
      const memberId = memberIdByUserId.get(update.userId);
      const original = entries.find((entry) => entry.userId === update.userId);
      if (!memberId || !original || original.priority === update.priority) continue;

      await db.waiverPriority.updateMany({
        where: { leagueId, ...inActiveSeason(leagueId), memberId },
        data: { priority: update.priority },
      });
    }
  }

  private async mapActionsToClaims(
    leagueId: string,
    actions: WaiverActionRow[]
  ): Promise<WaiverClaim[]> {
    if (actions.length === 0) return [];

    const memberIds = Array.from(new Set(actions.map((action) => action.memberId)));
    const [members, priorityRows] = await Promise.all([
      this.db.leagueMember.findMany({
        where: { leagueId, id: { in: memberIds } },
        select: { id: true, userId: true },
      }),
      this.loadPriorityRows(this.db, leagueId),
    ]);
    const userIdByMemberId = new Map(members.map((member) => [member.id, member.userId]));
    const priorityByMemberId = new Map(priorityRows.map((row) => [row.memberId, row.priority]));

    return actions
      .map((action): WaiverClaim | null => {
        const details = parseActionDetails(action.details);
        const playerId = readOptionalString(details.playerId);
        const userId = userIdByMemberId.get(action.memberId);
        if (!playerId || !userId) return null;

        const priority = readOptionalNumber(details.priority) ?? 1;
        return {
          id: action.id,
          leagueId: action.leagueId,
          userId,
          teamId: action.memberId,
          playerId,
          priority,
          waiverPriority: priorityByMemberId.get(action.memberId) ?? priority,
          status: action.status,
          createdAt: action.createdAt,
          processingAt: action.processingAt ?? undefined,
          ...(action.processedAt ? { processedAt: action.processedAt } : {}),
          ...(readOptionalString(details.dropPlayerId)
            ? { dropPlayerId: readOptionalString(details.dropPlayerId) }
            : {}),
          ...(typeof readOptionalNumber(details.bidAmount) === 'number'
            ? { bidAmount: readOptionalNumber(details.bidAmount) }
            : {}),
          ...(readOptionalString(details.failureReason)
            ? { reason: readOptionalString(details.failureReason) }
            : {}),
        };
      })
      .filter((claim): claim is WaiverClaim => claim !== null);
  }

  private async ensureLeaguePriorityRows(
    tx: PrismaWaiverStoreTransaction,
    leagueId: string,
    seasonId: string,
    waiverSettings: WaiverSettings
  ): Promise<void> {
    const [members, existingRows] = await Promise.all([
      tx.leagueMember.findMany({
        where: { leagueId },
        orderBy: [{ draftSlot: 'asc' }, { joinedAt: 'asc' }],
        select: { id: true },
      }),
      this.loadPriorityRows(tx, leagueId),
    ]);
    const draftPriorityMemberIds = await this.loadDraftPriorityMemberIds(tx, leagueId);
    const memberIds = new Set(members.map((member) => member.id));
    const orderedMembers =
      draftPriorityMemberIds.length > 0
        ? [
            ...draftPriorityMemberIds
              .filter((memberId) => memberIds.has(memberId))
              .map((memberId) => ({ id: memberId })),
            ...members.filter((member) => !draftPriorityMemberIds.includes(member.id)),
          ]
        : members;
    const existingMemberIds = new Set(existingRows.map((row) => row.memberId));
    const existingPriorities = existingRows.map((row) => row.priority);
    const firstPriority = existingPriorities.length > 0 ? Math.max(...existingPriorities) + 1 : 1;
    const missingMembers = orderedMembers.filter((member) => !existingMemberIds.has(member.id));
    if (missingMembers.length === 0) return;

    // Two first claims can both find no rows. skipDuplicates lets the second writer keep the rows the
    // first one created instead of failing the claim on the (leagueId, seasonId, memberId) unique key.
    await tx.waiverPriority.createMany({
      data: missingMembers.map((member, index) => ({
        id: randomUUID(),
        leagueId,
        seasonId,
        memberId: member.id,
        priority: firstPriority + index,
        remainingFAAB: waiverSettings.system === 'FAAB' ? (waiverSettings.faabBudget ?? 100) : null,
        pendingBidTotal: 0,
      })),
      skipDuplicates: true,
    });

    // New rows go after the existing ones, which would put a Bloodsucker without a row last.
    const pinnedMemberId = await loadPinnedPriorityMemberId(tx, leagueId);
    if (pinnedMemberId) await this.pinPriorityRows(tx, leagueId, pinnedMemberId);
  }

  /** Renumbers the order as the pinned member at 1 and everyone else, in their order, from 2. */
  private async pinPriorityRows(
    tx: PrismaWaiverStoreTransaction,
    leagueId: string,
    pinnedMemberId: string
  ): Promise<void> {
    const rows = await this.loadPriorityRows(tx, leagueId);
    if (!rows.some((row) => row.memberId === pinnedMemberId)) return;
    const ordered = [
      ...rows.filter((row) => row.memberId === pinnedMemberId),
      ...rows.filter((row) => row.memberId !== pinnedMemberId),
    ];
    for (const [index, row] of ordered.entries()) {
      if (row.priority === index + 1) continue;
      await tx.waiverPriority.updateMany({
        where: { leagueId, ...inActiveSeason(leagueId), memberId: row.memberId },
        data: { priority: index + 1 },
      });
    }
  }

  private async reservePendingBid(
    tx: PrismaWaiverStoreTransaction,
    input: {
      leagueId: string;
      memberId: string;
      bidAmount: number;
      waiverSettings: WaiverSettings;
    }
  ): Promise<void> {
    // Increment first, then check. A concurrent claim blocks on the row lock until this transaction
    // ends and then increments the committed total, so a check made after the write sees every
    // reservation; throwing rolls this increment back.
    await tx.waiverPriority.updateMany({
      where: {
        leagueId: input.leagueId,
        ...inActiveSeason(input.leagueId),
        memberId: input.memberId,
      },
      data: { pendingBidTotal: { increment: input.bidAmount } },
    });

    const [priority] = await this.loadPriorityRows(tx, input.leagueId, input.memberId);
    const remainingFAAB =
      typeof priority?.remainingFAAB === 'number'
        ? priority.remainingFAAB
        : input.waiverSettings.faabBudget;
    if (typeof remainingFAAB !== 'number') {
      throw new WaiverClaimStoreError('FAAB_BALANCE_UNAVAILABLE', 'FAAB balance unavailable');
    }

    if ((priority?.pendingBidTotal ?? input.bidAmount) > remainingFAAB) {
      throw new WaiverClaimStoreError('INSUFFICIENT_FAAB', 'Insufficient FAAB remaining');
    }
  }

  private async releasePendingBid(
    tx: Pick<PrismaWaiverStoreDb, 'waiverPriority'>,
    claim: WaiverClaim
  ): Promise<void> {
    if (typeof claim.bidAmount !== 'number' || claim.bidAmount <= 0) return;

    const member = {
      leagueId: claim.leagueId,
      ...inActiveSeason(claim.leagueId),
      memberId: claim.teamId,
    };
    // Floored at zero: decrement only what is reserved, otherwise clear the reservation.
    const released = await tx.waiverPriority.updateMany({
      where: { ...member, pendingBidTotal: { gte: claim.bidAmount } },
      data: { pendingBidTotal: { decrement: claim.bidAmount } },
    });
    if (released.count === 0) {
      await tx.waiverPriority.updateMany({ where: member, data: { pendingBidTotal: 0 } });
    }
  }

  private async loadDraftPriorityMemberIds(
    db: Pick<PrismaWaiverStoreDb, 'pick'>,
    leagueId: string
  ): Promise<string[]> {
    const rows = await db.pick.groupBy({
      by: ['memberId'],
      where: { draft: activeSeasonDraftWhere(leagueId) },
      _max: { overall: true },
    });

    return rows
      .sort((left, right) => (right._max.overall ?? 0) - (left._max.overall ?? 0))
      .map((row) => row.memberId);
  }

  private async loadPriorityRows(
    db: Pick<PrismaWaiverStoreDb, 'waiverPriority'>,
    leagueId: string,
    memberId?: string
  ): Promise<WaiverPriorityRow[]> {
    return db.waiverPriority.findMany({
      where: { leagueId, ...inActiveSeason(leagueId), ...(memberId ? { memberId } : {}) },
      orderBy: { priority: 'asc' },
      select: { memberId: true, priority: true, remainingFAAB: true, pendingBidTotal: true },
    });
  }
}
