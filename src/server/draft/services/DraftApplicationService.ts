import { DraftStatus, Prisma as PrismaNS } from '@prisma/client';

import { isPrismaUniqueViolation } from '@/lib/prismaErrors';
import { draftRepository } from '../repository/DraftRepository';
import { RosterProjectionService } from '@/server/rosters/RosterProjectionService';
import { closeBloodsuckerWindowAfterDraft } from '@/server/leagues/bloodsuckerAutoFill';
import { findLeagueFormatStartBlocker } from '@/server/leagues/leagueFormat';
import { MIN_LEAGUE_TEAMS } from '@/server/leagues/leagueCapacity';
import { lockLeagueRow } from '@/server/leagues/leagueRowLock';
import { writeLeagueSystemMessage } from '@/server/leagues/social/socialSystemEvents';
import {
  enqueuePushOrSkip,
  onTheClockPushKey,
  pickUndonePushKey,
} from '@/server/notifications/pushOutbox';
import { clearDraftPickSwaps } from '../draftOrderWriter';
import { resolveDraftStartPickTotal } from './draftStartPickTotal';
import { createAutoPickRosterFit, noOpenRosterSpotMessage } from '@/lib/draft/autoPickRosterFit';
import { PickWindowClosedError } from '../domain/pickWindowClosed';
import {
  computeActiveRemainingSeconds,
  computePickDeadlineWithQuietHours,
  normalizeOvernightPauseWindow,
} from '@/lib/draftQuietHours';
import { getDraftTotalRounds } from '@/lib/draftPickOwnership';
import { planKeeperDraftPicks } from '@/lib/keeperRules';
import { isSlowDraftPickSeconds, normalizeDraftPositionLimits } from '@/lib/draftSettings';
import {
  buildAvailableDraftPlayer,
  calculateStatlyZScores,
  loadDraftPlayerStatsLookup,
  type DraftPlayerStatsLookup,
} from '../readModels/draftPlayerReadModel';
import {
  assertActorTurn,
  assertCurrentPickIsOpen,
  assertDraftIsLive,
  buildNextDraftState,
  calculateDraftTurn,
  getRosterPickLimit,
} from '../domain/draftRules';

import type {
  DraftAggregate,
  DraftCommandEventType,
  DraftCommandResult,
  DraftLifecycleEventPayload,
  DraftLobbyEventPayload,
  DraftOutboxPayload,
  DraftPickEventPayload,
  DraftPickSnapshot,
  DraftPlayerSnapshot,
  DraftPoolExhaustedEventPayload,
  DraftSettingsSnapshot,
} from '../domain/draftTypes';

type PickCommandData = {
  /** Absent only when auto-pick found no player left and ended the draft instead. */
  pick?: { player: { id: string; name: string } };
  eventPick?: DraftPickEventPayload;
  idempotent?: boolean;
  wasQueued?: boolean;
  pickDeadlineAt?: string | null;
  pausedRemainingSeconds?: number | null;
  schedulingVersion?: number;
};

type LifecycleCommandData = {
  status: DraftStatus;
  startedAt?: string;
  pausedAt?: string;
  resumedAt?: string;
  lobbyStatus?: 'CLOSED' | 'OPEN' | 'COUNTDOWN' | 'LIVE';
  lobbyOpenAt?: string | null;
  scheduledStartAt?: string | null;
  noOp?: boolean;
  pickDeadlineAt?: string | null;
  schedulingVersion?: number;
};

type TxClient = PrismaNS.TransactionClient;

const START_TRANSACTION_OPTIONS = {
  isolationLevel: PrismaNS.TransactionIsolationLevel.ReadCommitted,
};

function resolveActiveQuietHours(settings: DraftSettingsSnapshot) {
  if (!isSlowDraftPickSeconds(settings.pickSeconds)) return null;
  return normalizeOvernightPauseWindow(
    settings.overnightPauseStartHour,
    settings.overnightPauseEndHour
  );
}

function buildPickDeadline(
  startedAt: Date,
  activeSeconds: number,
  settings?: DraftSettingsSnapshot
): Date {
  const quietWindow = settings ? resolveActiveQuietHours(settings) : null;
  if (!quietWindow) {
    return new Date(startedAt.getTime() + activeSeconds * 1000);
  }
  return computePickDeadlineWithQuietHours(
    startedAt,
    activeSeconds,
    settings?.timeZone ?? 'UTC',
    quietWindow
  );
}

function resolveClockDurationSeconds(
  startedAt: Date,
  deadlineAt: Date,
  baseSeconds: number
): number {
  const wallSeconds = Math.ceil((deadlineAt.getTime() - startedAt.getTime()) / 1000);
  return Math.max(1, baseSeconds, wallSeconds);
}

function calculatePausedRemainingSeconds(
  deadline: Date | null,
  fallbackSeconds: number,
  pausedAt: Date,
  settings?: DraftSettingsSnapshot
): number {
  if (!deadline) {
    return fallbackSeconds;
  }

  const quietWindow = settings ? resolveActiveQuietHours(settings) : null;
  if (quietWindow) {
    return computeActiveRemainingSeconds(
      pausedAt,
      deadline,
      settings?.timeZone ?? 'UTC',
      quietWindow
    );
  }

  return Math.max(0, Math.ceil((deadline.getTime() - pausedAt.getTime()) / 1000));
}

function buildCommandEvents(...events: DraftCommandEventType[]): DraftCommandEventType[] {
  return events;
}

type PickResult = DraftCommandResult<PickCommandData>;
type FilledPick = NonNullable<Awaited<ReturnType<typeof draftRepository.findPickByOverall>>>;

/**
 * The pick slot was taken by a concurrent writer (P2002 on draftId + overall). PostgreSQL has aborted
 * the transaction by then, so the slot is re-read outside it. A plain Error, not a Prisma error, so
 * the repository never retries it.
 */
class PickSlotTakenError extends Error {
  constructor(
    readonly overall: number,
    readonly playerId: string,
    readonly replay: (existing: FilledPick) => PickResult
  ) {
    super(`conflict:Pick slot ${overall} already filled`);
  }
}

/**
 * The manual pick's deadline had passed by the database clock. Thrown inside the pick transaction
 * so it rolls back with nothing written; makePick then makes the auto-pick for that clock revision.
 */
class PickDeadlinePassed extends Error {
  constructor(readonly schedulingVersion: number) {
    super('conflict:Pick deadline passed');
  }
}

// Runs a pick transaction. The pick that completes the draft projects the rosters and waiver priority
// in the same transaction, so a projection failure rolls the pick back and the draft stays LIVE.
// A unique violation is re-read outside the aborted transaction: the slot is replayed only when it
// holds the player this call asked for; anything else is refused.
async function transactPick(
  draftId: string,
  rosterProjection: Pick<RosterProjectionService, 'projectDraftInTx'>,
  work: (tx: PrismaNS.TransactionClient) => Promise<PickResult>
): Promise<PickResult> {
  try {
    return await draftRepository.transaction(async (tx) => {
      const result = await work(tx);
      // A replay wrote nothing, so the rosters it would project were projected by the original.
      if (result.isComplete && !result.data.idempotent) {
        await rosterProjection.projectDraftInTx(tx, {
          leagueId: result.leagueId,
          draftId: result.draftId,
        });
      }
      return result;
    });
  } catch (error) {
    if (!(error instanceof PickSlotTakenError)) throw error;
    const existing = await draftRepository.transaction((tx) =>
      draftRepository.findPickByOverall(tx, draftId, error.overall)
    );
    // An empty slot means the violation was the player, already drafted at another slot.
    if (!existing) throw new Error('bad_request:Player already picked');
    if (existing.player?.id !== error.playerId) {
      throw new Error('conflict:Pick slot already filled');
    }
    return error.replay(existing);
  }
}

// The pick a member already made at the pick number they named, returned as made, never re-written.
function replayExistingPick(
  draft: DraftAggregate,
  existing: FilledPick,
  snapshot: DraftPickSnapshot
): PickResult {
  return {
    draftId: draft.id,
    leagueId: draft.leagueId,
    isComplete: draft.status === DraftStatus.COMPLETED,
    currentPick: draft.currentPick,
    events: buildCommandEvents(),
    publishState: false,
    outboxEventIds: [],
    data: {
      pick: { player: { id: existing.player.id, name: existing.player.name } },
      eventPick: draftRepository.toEventPick(
        existing,
        snapshot.overall,
        snapshot.round,
        snapshot.slot
      ),
      idempotent: true,
      schedulingVersion: draft.schedulingVersion,
      pickDeadlineAt: draft.pickDeadlineAt?.toISOString() ?? null,
    },
  };
}

function assertCanManageDraftCommand(
  draft: DraftAggregate,
  actorUserId: string | undefined,
  action: string
): void {
  if (!actorUserId) {
    return;
  }

  // Rights come from the league, not the order: a commissioner who never picks still manages.
  if (!draft.managerUserIds.includes(actorUserId)) {
    throw new Error(`forbidden:Commissioner access required to ${action}`);
  }
}

/**
 * Whether the team can still fit a player of a given position, counting the players it has drafted.
 * Manual picks and auto-pick share this check; the bench takes anyone.
 */
async function loadTeamRosterFit(tx: TxClient, draft: DraftAggregate, memberId: string) {
  const draftedPositions = await draftRepository.listPlayerPositions(
    tx,
    draft.picks.filter((pick) => pick.memberId === memberId).map((pick) => pick.playerId)
  );
  return createAutoPickRosterFit(
    normalizeDraftPositionLimits(draft.settings.positionLimits),
    draftedPositions
  );
}

async function rankAvailablePlayersByStatlyZ(
  tx: TxClient,
  input: {
    excludedPlayerIds: string[];
    selectedCategories: readonly string[];
    categoryDirections?: DraftSettingsSnapshot['categoryDirections'];
    statsLookup?: DraftPlayerStatsLookup;
  }
): Promise<DraftPlayerSnapshot[]> {
  const candidates = await draftRepository.listAvailableAutoPickCandidates(
    tx,
    input.excludedPlayerIds
  );
  if (candidates.length === 0) {
    return [];
  }

  const statsLookup = input.statsLookup ?? (await loadDraftPlayerStatsLookup({}, tx));
  const projectedCandidates = candidates.map((player) =>
    buildAvailableDraftPlayer(
      {
        id: player.id,
        name: player.name,
        position: player.position ?? '',
        club: player.club ?? '',
      },
      statsLookup
    )
  );
  const zScores = calculateStatlyZScores(
    projectedCandidates,
    input.selectedCategories,
    input.categoryDirections
  );

  return [...candidates].sort((a, b) => {
    const aScore = zScores.get(a.id)?.score;
    const bScore = zScores.get(b.id)?.score;
    const aHasScore = typeof aScore === 'number';
    const bHasScore = typeof bScore === 'number';

    if (aHasScore && bHasScore && aScore !== bScore) {
      return bScore - aScore;
    }

    if (aHasScore !== bHasScore) {
      return aHasScore ? -1 : 1;
    }

    const positionCompare = String(a.position ?? '').localeCompare(String(b.position ?? ''));
    if (positionCompare !== 0) return positionCompare;

    return a.name.localeCompare(b.name);
  });
}

function buildClockTransitionEvents(input: {
  events: DraftCommandEventType[];
  payload?: Exclude<DraftOutboxPayload, null>;
}): Array<{
  event: DraftCommandEventType;
  payload: DraftOutboxPayload;
  publishState: boolean;
}> {
  return input.events.map((event, index) => ({
    event,
    payload: input.payload ?? null,
    publishState: index === input.events.length - 1,
  }));
}

const MAX_KEEPERS_NAMED = 10;
/** A pause shorter than this does not tell the coach on the clock again when the draft resumes. */
const RECENTLY_TOLD_MS = 10 * 60 * 1000;

// A kept player with no draft pick, no roster spot or no AFL club is left out of the draft. His team
// lost him without anyone choosing that, so the league is told as the draft starts.
async function reportUnplacedKeepers(
  tx: TxClient,
  input: {
    leagueId: string;
    seasonId: string;
    draftId: string;
    keepers: ReadonlyArray<{ memberId: string; playerName: string }>;
  }
): Promise<void> {
  if (input.keepers.length === 0) return;
  const members = await tx.leagueMember.findMany({
    where: { id: { in: input.keepers.map((keeper) => keeper.memberId) }, isActive: true },
    select: { id: true, teamName: true },
  });
  const teamNames = new Map(members.map((member) => [member.id, member.teamName]));
  const names = input.keepers.flatMap(({ memberId, playerName }) => {
    const teamName = teamNames.get(memberId);
    return teamName ? [`${playerName} (${teamName})`] : [];
  });
  if (names.length === 0) return;
  const more = names.length - MAX_KEEPERS_NAMED;
  await writeLeagueSystemMessage(tx, {
    leagueId: input.leagueId,
    seasonId: input.seasonId,
    eventType: 'DRAFT_KEEPERS_NOT_PLACED',
    relatedEntityId: input.draftId,
    content: `These kept players could not be added to their teams: ${names.slice(0, MAX_KEEPERS_NAMED).join(', ')}${more > 0 ? ` and ${more} more` : ''}. Any still in the player pool can be drafted.`,
  });
}

// Tells the coach whose turn has just come, on their phone. It never fails the draft command.
// `pickingMemberId` made the pick before by hand: with two turns in a row they are already here.
async function enqueueOnTheClockPush(
  tx: TxClient,
  draft: DraftAggregate,
  pick: number,
  pickingMemberId?: string
): Promise<void> {
  let participant: DraftAggregate['participants'][number];
  try {
    ({ participant } = calculateDraftTurn(
      draft.settings.draftType,
      pick,
      draft.participants,
      draft.pickOwnerships
    ));
  } catch {
    return; // An order nobody can be read from has nobody to tell. The command's own checks judge it.
  }
  if (participant.memberId === pickingMemberId) return;
  await enqueuePushOrSkip(tx, {
    leagueId: draft.leagueId,
    userIds: [participant.userId],
    preferenceKey: 'draftReminder',
    eventKey: onTheClockPushKey(draft.id, pick),
    eventType: 'DRAFT_ON_THE_CLOCK',
    title: 'You are on the clock',
    body: ({ league }) => `Pick ${pick} in ${league} is yours. Make it before the clock runs out.`,
    path: `/draft/${encodeURIComponent(draft.id)}`,
  });
}

// Writes the pick, clears it from every queue and moves the clock on, fenced on the scheduling version
// and pick number. A unique violation becomes PickSlotTakenError so transactPick can replay or refuse it.
async function commitPickInTx(
  tx: TxClient,
  draft: DraftAggregate,
  turn: { round: number; slot: number },
  input: { memberId: string; playerId: string; auto: boolean; wasQueued?: boolean }
): Promise<PickResult> {
  const { memberId, playerId, auto } = input;
  const queued = input.wasQueued === undefined ? {} : { wasQueued: input.wasQueued };
  try {
    const pick = await draftRepository.createPick(tx, {
      draftId: draft.id,
      overall: draft.currentPick,
      round: turn.round,
      slot: turn.slot,
      memberId,
      playerId,
      auto,
    });

    await draftRepository.removePlayerFromAllDraftQueues(tx, draft.id, playerId);

    const nextState = buildNextDraftState(draft);
    const transitionedAt = new Date();
    const nextSchedulingVersion = draft.schedulingVersion + 1;
    const nextPickStartedAt = nextState.isComplete ? null : transitionedAt;
    const pickDeadlineAt = nextPickStartedAt
      ? buildPickDeadline(nextPickStartedAt, draft.settings.pickSeconds, draft.settings)
      : null;
    const clockDurationSeconds =
      nextState.isComplete || !nextPickStartedAt || !pickDeadlineAt
        ? (draft.clockDurationSeconds ?? draft.settings.pickSeconds)
        : resolveClockDurationSeconds(
            nextPickStartedAt,
            pickDeadlineAt,
            draft.settings.pickSeconds
          );

    const eventPick = draftRepository.toEventPick(pick, draft.currentPick, turn.round, turn.slot);
    const eventPayload = {
      ...eventPick,
      currentPick: nextState.nextPick,
      status: nextState.isComplete ? DraftStatus.COMPLETED : draft.status,
      nextRound: nextState.nextRound,
      nextDirection: nextState.nextDirection,
      pickStartedAt: nextState.isComplete ? null : nextPickStartedAt?.toISOString(),
      pickDeadlineAt: pickDeadlineAt?.toISOString() ?? null,
      schedulingVersion: nextSchedulingVersion,
      durationSeconds: clockDurationSeconds,
      serverNow: transitionedAt.toISOString(),
      isComplete: nextState.isComplete,
    };
    const pickEvent = auto ? 'draft:auto-pick' : 'draft:pick-made';
    const events = nextState.isComplete
      ? buildCommandEvents(pickEvent, 'draft:completed')
      : buildCommandEvents(pickEvent);
    const transition = await draftRepository.transitionDraftClock(tx, {
      draftId: draft.id,
      leagueId: draft.leagueId,
      currentSchedulingVersion: draft.schedulingVersion,
      expectedStatus: DraftStatus.LIVE,
      expectedCurrentPick: draft.currentPick,
      status: nextState.isComplete ? DraftStatus.COMPLETED : DraftStatus.LIVE,
      currentPick: nextState.nextPick,
      ...(!nextState.isComplete
        ? { round: nextState.nextRound, direction: nextState.nextDirection }
        : {}),
      ...(nextState.isComplete ? { completedAt: transitionedAt } : {}),
      pickStartedAt: nextPickStartedAt,
      pickDeadlineAt,
      pausedRemainingSeconds: null,
      clockDurationSeconds,
      events: buildClockTransitionEvents({ events, payload: eventPayload }),
    });
    if (transition.count !== 1) {
      throw new Error('conflict:Draft scheduling changed');
    }
    if (!nextState.isComplete) {
      await enqueueOnTheClockPush(tx, draft, nextState.nextPick, auto ? undefined : memberId);
    }

    return {
      draftId: draft.id,
      leagueId: draft.leagueId,
      isComplete: nextState.isComplete,
      currentPick: nextState.nextPick,
      events,
      publishState: true,
      outboxEventIds: transition.events.map((event) => event.id),
      data: {
        pick: { player: { id: pick.player.id, name: pick.player.name } },
        ...queued,
        eventPick,
        schedulingVersion: nextSchedulingVersion,
        pickDeadlineAt: pickDeadlineAt?.toISOString() ?? null,
      },
    };
  } catch (error) {
    if (!isPrismaUniqueViolation(error)) throw error;
    throw new PickSlotTakenError(draft.currentPick, playerId, (existing) => ({
      draftId: draft.id,
      leagueId: draft.leagueId,
      isComplete: draft.currentPick + 1 > draft.totalPicks,
      currentPick: Math.min(draft.currentPick + 1, draft.totalPicks + 1),
      events: buildCommandEvents(),
      publishState: false,
      outboxEventIds: [],
      data: {
        pick: { player: { id: existing.player.id, name: existing.player.name } },
        ...queued,
        eventPick: draftRepository.toEventPick(existing, draft.currentPick, turn.round, turn.slot),
        idempotent: true,
        schedulingVersion: draft.schedulingVersion,
        pickDeadlineAt: draft.pickDeadlineAt?.toISOString() ?? null,
      },
    }));
  }
}

// Ends the draft at the pick it is on when no player is left to take. The pool is shared by every
// team, so no later pick could be filled either. The pick total shrinks to the picks made, and
// transactPick projects the rosters as it does for a last pick.
async function completeExhaustedDraftInTx(
  tx: TxClient,
  draft: DraftAggregate
): Promise<PickResult> {
  const completedAt = new Date();
  const schedulingVersion = draft.schedulingVersion + 1;
  const clockDurationSeconds = draft.clockDurationSeconds ?? draft.settings.pickSeconds;
  const payload: DraftPoolExhaustedEventPayload = {
    status: DraftStatus.COMPLETED,
    reason: 'PLAYER_POOL_EXHAUSTED',
    currentPick: draft.currentPick,
    plannedTotalPicks: draft.totalPicks,
    schedulingVersion,
    durationSeconds: clockDurationSeconds,
    serverNow: completedAt.toISOString(),
  };
  const events = buildCommandEvents('draft:completed');
  const transition = await draftRepository.transitionDraftClock(tx, {
    draftId: draft.id,
    leagueId: draft.leagueId,
    currentSchedulingVersion: draft.schedulingVersion,
    expectedStatus: DraftStatus.LIVE,
    expectedCurrentPick: draft.currentPick,
    status: DraftStatus.COMPLETED,
    totalPicks: draft.currentPick - 1,
    completedAt,
    pickStartedAt: null,
    pickDeadlineAt: null,
    pausedRemainingSeconds: null,
    clockDurationSeconds,
    events: buildClockTransitionEvents({ events, payload }),
  });
  if (transition.count !== 1) {
    throw new Error('conflict:Draft scheduling changed');
  }

  return {
    draftId: draft.id,
    leagueId: draft.leagueId,
    isComplete: true,
    currentPick: draft.currentPick,
    events,
    publishState: true,
    outboxEventIds: transition.events.map((event) => event.id),
    data: { schedulingVersion, pickDeadlineAt: null },
  };
}

export class DraftApplicationService {
  constructor(private readonly rosterProjectionService = new RosterProjectionService()) {}

  async startDraft(input: {
    draftId: string;
    actorUserId?: string;
  }): Promise<DraftCommandResult<LifecycleCommandData>> {
    const { draftId } = input;

    // READ COMMITTED, with the League row locked before anything is read: joins, leaves and settings
    // saves take the same lock but never write the Draft row, so a Serializable snapshot taken before
    // the lock would still show the order and members from before them. Each read after the lock
    // sees what they committed. transitionDraftClock fences status and version, so the transition
    // does not need Serializable.
    const result = await draftRepository.transaction(async (tx) => {
      const leagueId = await draftRepository.findDraftLeagueId(tx, draftId);
      if (!leagueId) {
        throw new Error('not_found:Draft not found');
      }
      // BR-02, BR-06: the format and Bloodsucker lock once the draft starts. The League row lock
      // serialises this with a settings save, which takes the same lock and re-reads the draft
      // before writing: whichever commits second sees the other.
      await lockLeagueRow(tx, leagueId);

      const draft = await draftRepository.getDraftAggregate(tx, draftId);
      if (!draft) {
        throw new Error('not_found:Draft not found');
      }

      assertCanManageDraftCommand(draft, input.actorUserId, 'start drafts');

      if (draft.status !== DraftStatus.SCHEDULED) {
        throw new Error(
          `bad_request:Draft ${draftId} is not in a startable state: ${draft.status}`
        );
      }

      if (draft.participants.length === 0) {
        throw new Error('bad_request:Draft configuration is incomplete');
      }

      // The same minimum the Draft tab and the readiness blocker use; this is the one that binds,
      // because every start (the room button and the scheduled worker) comes through here.
      if (draft.participants.length < MIN_LEAGUE_TEAMS) {
        throw new Error(
          `bad_request:At least ${MIN_LEAGUE_TEAMS} teams are required to run a draft.`
        );
      }

      const formatBlocker = await findLeagueFormatStartBlocker(tx, draft.leagueId);
      if (formatBlocker) {
        throw new Error(`bad_request:${formatBlocker.message}`);
      }

      // The stored total dates from when the draft room was made; teams have joined and left since.
      const totalPicks = await resolveDraftStartPickTotal(tx, draft);
      const startTotalRounds = getDraftTotalRounds(totalPicks, draft.participants.length);
      const hadOutOfRangeSwap = Boolean(
        draft.pickOwnerships?.some((entry) => entry.round > startTotalRounds)
      );
      if (hadOutOfRangeSwap) {
        await clearDraftPickSwaps(tx, draftId, 'fewer-rounds');
      }
      const effectivePickOwnerships = hadOutOfRangeSwap ? [] : (draft.pickOwnerships ?? []);

      const startedAt = new Date();
      let startCurrentPick = draft.currentPick;
      let startRound = draft.round;
      let startDirection = draft.direction;
      let startCompleted = false;
      let keeperPicksCount = 0;

      // Materialise locked pre-draft keepers into each team's earliest owned pick slots.
      const keeperCount = draft.settings.keeperCount ?? 0;
      if (keeperCount > 0 && draft.seasonId && draft.picks.length === 0 && tx.leagueKeeper) {
        const keeperRows = await tx.leagueKeeper.findMany({
          where: {
            leagueId: draft.leagueId,
            seasonId: draft.seasonId,
          },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          select: {
            memberId: true,
            playerId: true,
            player: { select: { name: true, position: true, active: true } },
          },
        });

        if (keeperRows.length > 0) {
          const keepersByMemberId = new Map<string, string[]>();
          const playerPositionsById = new Map<string, string | null>();
          for (const row of keeperRows) {
            if (!row.player.active) continue;
            const list = keepersByMemberId.get(row.memberId) ?? [];
            list.push(row.playerId);
            keepersByMemberId.set(row.memberId, list);
            playerPositionsById.set(row.playerId, row.player.position);
          }

          const plan = planKeeperDraftPicks({
            draftType: draft.settings.draftType,
            totalPicks,
            participants: draft.participants,
            pickOwnerships: effectivePickOwnerships,
            keepersByMemberId,
            keeperCount,
            positionLimits: normalizeDraftPositionLimits(draft.settings.positionLimits),
            playerPositionsById,
          });

          const placed = new Set(plan.assignments.map((assignment) => assignment.playerId));
          await reportUnplacedKeepers(tx, {
            leagueId: draft.leagueId,
            seasonId: draft.seasonId,
            draftId,
            keepers: keeperRows
              .filter((row) => !placed.has(row.playerId))
              .map((row) => ({ memberId: row.memberId, playerName: row.player.name })),
          });

          if (plan.assignments.length > 0) {
            keeperPicksCount = plan.assignments.length;
            await tx.pick.createMany({
              data: plan.assignments.map((assignment) => ({
                draftId,
                overall: assignment.overall,
                round: assignment.round,
                slot: assignment.slot,
                memberId: assignment.memberId,
                playerId: assignment.playerId,
                auto: false,
                isKeeper: true,
                madeAt: startedAt,
              })),
            });
            await tx.preDraftQueue.deleteMany({
              where: {
                draftId,
                playerId: { in: plan.assignments.map((assignment) => assignment.playerId) },
              },
            });
            await tx.leagueKeeper.updateMany({
              where: { leagueId: draft.leagueId, seasonId: draft.seasonId },
              data: { lockedAt: startedAt },
            });

            startCurrentPick = plan.firstOpenOverall;
            startCompleted = plan.isDraftComplete;
            if (!startCompleted) {
              const openingTurn = calculateDraftTurn(
                draft.settings.draftType,
                startCurrentPick,
                draft.participants,
                effectivePickOwnerships
              );
              startRound = openingTurn.round;
              startDirection = openingTurn.direction;
            }
          }
        }
      }

      const pickDeadlineAt = startCompleted
        ? null
        : buildPickDeadline(startedAt, draft.settings.pickSeconds, draft.settings);
      const clockDurationSeconds =
        startCompleted || !pickDeadlineAt
          ? draft.settings.pickSeconds
          : resolveClockDurationSeconds(startedAt, pickDeadlineAt, draft.settings.pickSeconds);
      const lobbyUpdated = await draftRepository.updateDraftLobbyState(tx, {
        draftId,
        toLobbyStatus: 'LIVE',
      });

      if (lobbyUpdated.count !== 1) {
        throw new Error('conflict:Draft lobby state changed');
      }

      const schedulingVersion = draft.schedulingVersion + 1;
      const nextStatus = startCompleted ? DraftStatus.COMPLETED : DraftStatus.LIVE;
      const eventPayload: DraftLifecycleEventPayload | DraftPoolExhaustedEventPayload =
        startCompleted
          ? {
              status: DraftStatus.COMPLETED,
              reason: 'KEEPERS_FILLED',
              currentPick: startCurrentPick,
              plannedTotalPicks: totalPicks,
              schedulingVersion,
              durationSeconds: clockDurationSeconds,
              serverNow: startedAt.toISOString(),
            }
          : {
              status: DraftStatus.LIVE,
              schedulingVersion,
              durationSeconds: clockDurationSeconds,
              serverNow: startedAt.toISOString(),
              pickStartedAt: startedAt.toISOString(),
              pickDeadlineAt: pickDeadlineAt!.toISOString(),
              pausedRemainingSeconds: null,
              ...(keeperPicksCount > 0 ? { keeperPicksCount } : {}),
            };
      const events = startCompleted
        ? buildCommandEvents('draft:completed')
        : buildCommandEvents('draft:started');
      const transition = await draftRepository.transitionDraftClock(tx, {
        draftId,
        leagueId: draft.leagueId,
        currentSchedulingVersion: draft.schedulingVersion,
        expectedStatus: DraftStatus.SCHEDULED,
        expectedCurrentPick: draft.currentPick,
        status: nextStatus,
        currentPick: startCurrentPick,
        round: startRound,
        direction: startDirection,
        totalPicks,
        startedAt,
        completedAt: startCompleted ? startedAt : null,
        pickStartedAt: startCompleted ? null : startedAt,
        pickDeadlineAt,
        pausedRemainingSeconds: null,
        clockDurationSeconds,
        events: buildClockTransitionEvents({ events, payload: eventPayload }),
      });
      if (transition.count !== 1) {
        throw new Error('conflict:Draft scheduling changed');
      }
      if (startCompleted) {
        await this.rosterProjectionService.projectDraftInTx(tx, {
          leagueId: draft.leagueId,
          draftId,
        });
      } else {
        await enqueueOnTheClockPush(
          tx,
          { ...draft, pickOwnerships: effectivePickOwnerships },
          startCurrentPick
        );
      }
      const outboxEventIds = transition.events.map((event) => event.id);

      return {
        draftId,
        leagueId: draft.leagueId,
        isComplete: startCompleted,
        currentPick: startCurrentPick,
        events,
        publishState: true,
        outboxEventIds,
        data: {
          status: nextStatus,
          startedAt: startedAt.toISOString(),
          pickDeadlineAt: pickDeadlineAt?.toISOString() ?? null,
          schedulingVersion,
        },
      };
    }, START_TRANSACTION_OPTIONS);

    if (result.isComplete) {
      await closeBloodsuckerWindowAfterDraft(result.leagueId);
    }

    return result;
  }

  async openScheduledLobby(input: {
    draftId: string;
    leagueId: string;
  }): Promise<DraftCommandResult<LifecycleCommandData>> {
    const { draftId, leagueId } = input;

    return draftRepository.transaction(async (tx) => {
      const draft = await draftRepository.findDraftScheduleById(tx, draftId);
      if (!draft?.league?.settings || draft.leagueId !== leagueId) {
        throw new Error('not_found:Draft not found');
      }
      const scheduledStartAt = draft.league.settings.startAt;

      if (draft.status !== DraftStatus.SCHEDULED) {
        return {
          draftId: draft.id,
          leagueId: draft.leagueId,
          isComplete: false,
          currentPick: draft.currentPick,
          events: buildCommandEvents(),
          publishState: false,
          outboxEventIds: [],
          data: {
            status: draft.status,
            lobbyStatus:
              draft.status === DraftStatus.LIVE
                ? 'LIVE'
                : ((draft.lobbyStatus as LifecycleCommandData['lobbyStatus']) ?? 'CLOSED'),
            lobbyOpenAt: draft.lobbyOpenAt?.toISOString() ?? null,
            scheduledStartAt: scheduledStartAt?.toISOString() ?? null,
            noOp: true,
          },
        };
      }

      if (draft.lobbyStatus === 'COUNTDOWN' || draft.lobbyStatus === 'LIVE') {
        return {
          draftId: draft.id,
          leagueId: draft.leagueId,
          isComplete: false,
          currentPick: draft.currentPick,
          events: buildCommandEvents(),
          publishState: false,
          outboxEventIds: [],
          data: {
            status: draft.status,
            lobbyStatus: draft.lobbyStatus as LifecycleCommandData['lobbyStatus'],
            lobbyOpenAt: draft.lobbyOpenAt?.toISOString() ?? null,
            scheduledStartAt: scheduledStartAt?.toISOString() ?? null,
            noOp: true,
          },
        };
      }

      if (!scheduledStartAt) {
        throw new Error('conflict:Draft start time has not been scheduled');
      }

      const lobbyOpenAt = new Date();
      const updated = await draftRepository.updateDraftLobbyState(tx, {
        draftId: draft.id,
        fromStatus: DraftStatus.SCHEDULED,
        expectedLobbyStatus: draft.lobbyStatus,
        toLobbyStatus: 'COUNTDOWN',
        lobbyOpenAt,
      });

      if (updated.count !== 1) {
        throw new Error('conflict:Draft lobby state changed');
      }

      // The opening is a sequenced outbox event in the same transaction, so a failed publish is
      // redelivered by the outbox sweep and v2 rooms see it in sequence. The clock does not move,
      // so the event carries the current scheduling version as its state revision.
      const lobbyPayload: DraftLobbyEventPayload = {
        status: 'COUNTDOWN',
        schedulingVersion: draft.schedulingVersion,
        durationSeconds: draft.clockDurationSeconds ?? draft.league.settings.pickSeconds,
        serverNow: lobbyOpenAt.toISOString(),
        lobbyOpenAt: lobbyOpenAt.toISOString(),
        scheduledStartAt: scheduledStartAt.toISOString(),
      };
      const events = buildCommandEvents('draft:lobby-opened');
      const outboxEvents = await draftRepository.createDraftEvents(tx, [
        {
          draftId: draft.id,
          leagueId: draft.leagueId,
          event: 'draft:lobby-opened',
          payload: lobbyPayload,
          publishState: true,
          clockRevision: draft.schedulingVersion,
        },
      ]);

      return {
        draftId: draft.id,
        leagueId: draft.leagueId,
        isComplete: false,
        currentPick: draft.currentPick,
        events,
        publishState: true,
        outboxEventIds: outboxEvents.map((event) => event.id),
        data: {
          status: DraftStatus.SCHEDULED,
          lobbyStatus: 'COUNTDOWN',
          lobbyOpenAt: lobbyOpenAt.toISOString(),
          scheduledStartAt: scheduledStartAt.toISOString(),
        },
      };
    });
  }

  /**
   * `expectedOverall` is the pick the client meant. A retry or a second tab must not land the
   * choice on a later turn: the same player at that pick by the same member replays, and any other
   * pick number than the current one is refused. Without it the pick goes to the current turn.
   */
  async makePick(input: {
    draftId: string;
    actorUserId: string;
    playerId: string;
    expectedOverall?: number;
  }): Promise<DraftCommandResult<PickCommandData>> {
    const { draftId, actorUserId, playerId, expectedOverall } = input;

    let result: PickResult;
    try {
      result = await this.transactManualPick(draftId, actorUserId, playerId, expectedOverall);
    } catch (error) {
      if (!(error instanceof PickDeadlinePassed)) throw error;
      // The same command the expiry job runs, fenced to the clock revision that ran out, so a
      // worker or commissioner that got there first turns this into a conflict, never a second pick.
      const autoPick = await this.autoPick({
        draftId,
        expectedSchedulingVersion: error.schedulingVersion,
        requireExpired: true,
      });
      throw new PickWindowClosedError(autoPick);
    }

    if (result.isComplete) {
      await closeBloodsuckerWindowAfterDraft(result.leagueId);
    }

    return result;
  }

  private transactManualPick(
    draftId: string,
    actorUserId: string,
    playerId: string,
    expectedOverall: number | undefined
  ): Promise<PickResult> {
    return transactPick(draftId, this.rosterProjectionService, async (tx) => {
      const draft = await draftRepository.getDraftAggregate(tx, draftId);
      if (!draft) {
        throw new Error('not_found:Draft not found');
      }

      const actingParticipant = draft.participants.find(
        (participant) => participant.userId === actorUserId
      );
      const pickAtExpected =
        expectedOverall === undefined
          ? undefined
          : draft.picks.find((pick) => pick.overall === expectedOverall);
      if (
        pickAtExpected &&
        actingParticipant &&
        pickAtExpected.memberId === actingParticipant.memberId &&
        pickAtExpected.playerId === playerId
      ) {
        const existing = await draftRepository.findPickByOverall(
          tx,
          draftId,
          pickAtExpected.overall
        );
        if (existing) return replayExistingPick(draft, existing, pickAtExpected);
      }

      assertDraftIsLive(draft);
      assertCurrentPickIsOpen(draft);

      if (!actingParticipant) {
        throw new Error('forbidden:Not a member of this league');
      }

      if (expectedOverall !== undefined && expectedOverall !== draft.currentPick) {
        if (expectedOverall > draft.currentPick) {
          throw new Error('conflict:Draft state changed. Refresh and try again.');
        }
        if (pickAtExpected?.memberId === actingParticipant.memberId && pickAtExpected.auto) {
          throw new Error('conflict:Your pick window closed and the pick was made for you.');
        }
        throw new Error('conflict:That pick has already been made. The board has moved on.');
      }

      const turn = assertActorTurn(draft, actingParticipant.memberId);
      // The clock always auto-picks when it runs out. A worker that is down or late must not turn
      // the deadline into extra time, so a pick after it gets the auto-pick, made below.
      if (await draftRepository.isPickDeadlinePassed(tx, draft)) {
        throw new PickDeadlinePassed(draft.schedulingVersion);
      }

      const player = await draftRepository.findPlayer(tx, playerId);
      if (!player || !player.active) {
        throw new Error('bad_request:Player not found or not available');
      }

      const memberPickCount = draft.picks.filter(
        (pick) => pick.memberId === actingParticipant.memberId
      ).length;
      if (memberPickCount >= getRosterPickLimit(draft)) {
        throw new Error('bad_request:Roster is full');
      }

      const fitsRoster = await loadTeamRosterFit(tx, draft, actingParticipant.memberId);
      if (!fitsRoster(player.position)) {
        throw new Error(`bad_request:${noOpenRosterSpotMessage(player.position)}`);
      }

      return commitPickInTx(tx, draft, turn, {
        memberId: actingParticipant.memberId,
        playerId,
        auto: false,
      });
    });
  }

  async autoPick(input: {
    draftId: string;
    actorUserId?: string;
    expectedSchedulingVersion?: number;
    requireExpired?: boolean;
  }): Promise<DraftCommandResult<PickCommandData>> {
    const { draftId } = input;
    // Preload immutable season stats outside the Serializable transaction to avoid full-table
    // PlayerSeasonStat scans while holding a Serializable snapshot.
    const preloadedStatsLookup = await loadDraftPlayerStatsLookup({});

    const result = await transactPick(draftId, this.rosterProjectionService, async (tx) => {
      const draft = await draftRepository.getDraftAggregate(tx, draftId);
      if (!draft) {
        throw new Error('not_found:Draft not found');
      }

      assertCanManageDraftCommand(draft, input.actorUserId, 'run auto-pick');

      // A pause, a pick or the last pick bumps the revision, so a stale expiry job reads as a
      // lost race here rather than as a bad request from the state checks below.
      if (
        input.expectedSchedulingVersion !== undefined &&
        draft.schedulingVersion !== input.expectedSchedulingVersion
      ) {
        throw new Error('conflict:Draft scheduling changed');
      }
      assertDraftIsLive(draft);
      assertCurrentPickIsOpen(draft);
      // The database clock decides, the same one a late manual pick is judged by.
      if (input.requireExpired && !(await draftRepository.isPickDeadlinePassed(tx, draft))) {
        throw new Error('conflict:Pick clock has not expired');
      }

      const turn = calculateDraftTurn(
        draft.settings.draftType,
        draft.currentPick,
        draft.participants,
        draft.pickOwnerships
      );
      const excludedPlayerIds = draft.picks.map((pick) => pick.playerId);

      // One rule for every league, as ESPN and Yahoo do it: the manager's queue in order, then the
      // best-rated player, skipping anyone whose position the team can no longer fit. If nobody
      // fits, the queue and then the best-rated player are taken anyway so the draft still ends.
      const memberId = turn.participant.memberId;
      const [queuedPlayers, fitsRoster] = await Promise.all([
        draftRepository.listQueuedPlayers(tx, draftId, memberId, excludedPlayerIds),
        loadTeamRosterFit(tx, draft, memberId),
      ]);

      let selectedPlayer: DraftPlayerSnapshot | null =
        queuedPlayers.find((player) => fitsRoster(player.position)) ?? null;
      let wasQueued = selectedPlayer !== null;

      if (!selectedPlayer) {
        const ranked = await rankAvailablePlayersByStatlyZ(tx, {
          excludedPlayerIds,
          selectedCategories: draft.settings.selectedCategories,
          categoryDirections: draft.settings.categoryDirections,
          statsLookup: preloadedStatsLookup,
        });
        selectedPlayer = ranked.find((player) => fitsRoster(player.position)) ?? null;
        if (!selectedPlayer && queuedPlayers.length > 0) {
          selectedPlayer = queuedPlayers[0];
          wasQueued = true;
        }
        selectedPlayer ??= ranked[0] ?? null;
      }

      // Nobody left in the pool: the catalogue sync can retire players after the pick total was set.
      if (!selectedPlayer) {
        return completeExhaustedDraftInTx(tx, draft);
      }

      return commitPickInTx(tx, draft, turn, {
        memberId: turn.participant.memberId,
        playerId: selectedPlayer.id,
        auto: true,
        wasQueued,
      });
    });

    if (result.isComplete) {
      await closeBloodsuckerWindowAfterDraft(result.leagueId);
    }

    return result;
  }

  async pauseDraft(input: {
    draftId: string;
    actorUserId: string;
  }): Promise<DraftCommandResult<LifecycleCommandData>> {
    const { draftId, actorUserId } = input;

    const result = await draftRepository.transaction(async (tx) => {
      const draft = await draftRepository.getDraftAggregate(tx, draftId);
      if (!draft) {
        throw new Error('not_found:Draft not found');
      }

      assertCanManageDraftCommand(draft, actorUserId, 'pause drafts');

      if (draft.status !== DraftStatus.LIVE) {
        throw new Error('bad_request:Only live drafts can be paused');
      }

      const pausedAt = new Date();
      const hasQuietHours = resolveActiveQuietHours(draft.settings) !== null;
      const clockDurationSeconds = hasQuietHours
        ? draft.settings.pickSeconds
        : (draft.clockDurationSeconds ?? draft.settings.pickSeconds);
      const pausedRemainingSeconds = calculatePausedRemainingSeconds(
        draft.pickDeadlineAt,
        clockDurationSeconds,
        pausedAt,
        draft.settings
      );

      const serverNow = pausedAt.toISOString();
      const schedulingVersion = draft.schedulingVersion + 1;
      const lifecyclePayload: DraftLifecycleEventPayload = {
        status: DraftStatus.PAUSED,
        schedulingVersion,
        durationSeconds: clockDurationSeconds,
        serverNow,
        pickStartedAt: null,
        pickDeadlineAt: null,
        pausedRemainingSeconds,
      };
      const events = buildCommandEvents('draft:paused');
      const transition = await draftRepository.transitionDraftClock(tx, {
        draftId,
        leagueId: draft.leagueId,
        currentSchedulingVersion: draft.schedulingVersion,
        expectedStatus: DraftStatus.LIVE,
        expectedCurrentPick: draft.currentPick,
        status: DraftStatus.PAUSED,
        pickStartedAt: null,
        pickDeadlineAt: null,
        pausedRemainingSeconds,
        clockDurationSeconds,
        events: buildClockTransitionEvents({ events, payload: lifecyclePayload }),
      });
      if (transition.count !== 1) {
        throw new Error('conflict:Draft scheduling changed');
      }
      const outboxEventIds = transition.events.map((event) => event.id);

      return {
        draftId,
        leagueId: draft.leagueId,
        isComplete: false,
        currentPick: draft.currentPick,
        events,
        publishState: true,
        outboxEventIds,
        data: {
          status: DraftStatus.PAUSED,
          pausedAt: serverNow,
          pausedRemainingSeconds,
          schedulingVersion,
        },
      };
    });

    return result;
  }

  /**
   * Takes back the last pick of a paused draft, so the same team picks again with a full clock when it
   * resumes. `overall` is the pick the commissioner saw: a second click, or a pick made since, is
   * refused instead of taking back another one. Kept players are not picks and stay.
   */
  async undoLastPick(input: {
    draftId: string;
    actorUserId: string;
    overall: number;
  }): Promise<DraftCommandResult<LifecycleCommandData & { undoneOverall: number }>> {
    const { draftId, actorUserId, overall } = input;

    return draftRepository.transaction(async (tx) => {
      const draft = await draftRepository.getDraftAggregate(tx, draftId);
      if (!draft) {
        throw new Error('not_found:Draft not found');
      }

      assertCanManageDraftCommand(draft, actorUserId, 'undo picks');

      if (draft.status !== DraftStatus.PAUSED) {
        throw new Error('bad_request:Pause the draft before you undo a pick');
      }

      const pick = await tx.pick.findFirst({
        where: { draftId, isKeeper: false, overall: { lt: draft.currentPick } },
        orderBy: { overall: 'desc' },
        include: {
          player: { select: { name: true } },
          member: { select: { userId: true, teamName: true } },
          draft: { select: { seasonId: true } },
        },
      });
      if (!pick) throw new Error('bad_request:There is no pick to undo');
      if (pick.overall !== overall) {
        throw new Error('conflict:The last pick has changed. Check the board and try again.');
      }

      const turn = calculateDraftTurn(
        draft.settings.draftType,
        overall,
        draft.participants,
        draft.pickOwnerships
      );
      const undoneAt = new Date();
      const schedulingVersion = draft.schedulingVersion + 1;
      const pausedRemainingSeconds = draft.settings.pickSeconds;
      const events = buildCommandEvents('draft:pick-undone');
      const transition = await draftRepository.transitionDraftClock(tx, {
        draftId,
        leagueId: draft.leagueId,
        currentSchedulingVersion: draft.schedulingVersion,
        expectedStatus: DraftStatus.PAUSED,
        expectedCurrentPick: draft.currentPick,
        status: DraftStatus.PAUSED,
        currentPick: overall,
        round: turn.round,
        direction: turn.direction,
        pickStartedAt: null,
        pickDeadlineAt: null,
        pausedRemainingSeconds,
        clockDurationSeconds: draft.settings.pickSeconds,
        events: buildClockTransitionEvents({
          events,
          payload: {
            status: DraftStatus.PAUSED,
            schedulingVersion,
            durationSeconds: draft.settings.pickSeconds,
            serverNow: undoneAt.toISOString(),
            pickStartedAt: null,
            pickDeadlineAt: null,
            pausedRemainingSeconds,
          },
        }),
      });
      if (transition.count !== 1) {
        throw new Error('conflict:Draft scheduling changed');
      }
      await tx.pick.delete({ where: { id: pick.id } });
      // These two turns start again, and an alert is queued once per turn number: forget the old ones.
      await tx.notificationDelivery.deleteMany({
        where: {
          channel: 'PUSH',
          eventKey: {
            in: [overall, draft.currentPick].map((turn) => onTheClockPushKey(draftId, turn)),
          },
        },
      });

      const actor = await tx.leagueMember.findFirst({
        where: { leagueId: draft.leagueId, userId: actorUserId },
        select: { id: true, teamName: true },
      });
      await tx.leagueCompetitionAudit.create({
        data: {
          leagueId: draft.leagueId,
          actorMemberId: actor?.id ?? null,
          eventType: 'DRAFT_PICK_UNDONE',
          payloadJson: {
            draftId,
            overall,
            memberId: pick.memberId,
            playerId: pick.playerId,
            auto: pick.auto,
            madeAt: pick.madeAt.toISOString(),
          },
        },
      });
      await writeLeagueSystemMessage(tx, {
        leagueId: draft.leagueId,
        seasonId: pick.draft.seasonId,
        eventType: 'DRAFT_PICK_UNDONE',
        relatedEntityId: pick.id,
        content: `${actor ? `Commissioner ${actor.teamName}` : 'A commissioner'} undid pick ${overall}: ${pick.member.teamName} had drafted ${pick.player.name}.`,
      });
      if (pick.member.userId !== actorUserId) {
        await enqueuePushOrSkip(tx, {
          leagueId: draft.leagueId,
          userIds: [pick.member.userId],
          preferenceKey: 'draftReminder',
          eventKey: pickUndonePushKey(draftId, schedulingVersion),
          eventType: 'DRAFT_ON_THE_CLOCK',
          title: 'Your pick was undone',
          body: ({ league }) =>
            `Pick ${overall} in ${league} is yours again. Choose a player when the draft resumes.`,
          path: `/draft/${encodeURIComponent(draftId)}`,
        });
      }

      return {
        draftId,
        leagueId: draft.leagueId,
        isComplete: false,
        currentPick: overall,
        events,
        publishState: true,
        outboxEventIds: transition.events.map((event) => event.id),
        data: { status: DraftStatus.PAUSED, undoneOverall: overall, schedulingVersion },
      };
    });
  }

  async resumeDraft(input: {
    draftId: string;
    actorUserId: string;
  }): Promise<DraftCommandResult<LifecycleCommandData>> {
    const { draftId, actorUserId } = input;

    const result = await draftRepository.transaction(async (tx) => {
      // A settings save changes the overnight pause and time zone under this lock while the draft is
      // paused, and the deadline below is worked out from them. READ COMMITTED, as for startDraft.
      const leagueId = await draftRepository.findDraftLeagueId(tx, draftId);
      if (!leagueId) {
        throw new Error('not_found:Draft not found');
      }
      await lockLeagueRow(tx, leagueId);
      const draft = await draftRepository.getDraftAggregate(tx, draftId);
      if (!draft) {
        throw new Error('not_found:Draft not found');
      }

      assertCanManageDraftCommand(draft, actorUserId, 'resume drafts');

      if (draft.status !== DraftStatus.PAUSED) {
        throw new Error('bad_request:Only paused drafts can be resumed');
      }

      const resumedAt = new Date();
      const remainingSeconds =
        draft.pausedRemainingSeconds ?? draft.clockDurationSeconds ?? draft.settings.pickSeconds;
      const pickDeadlineAt = buildPickDeadline(resumedAt, remainingSeconds, draft.settings);
      const clockDurationSeconds = resolveClockDurationSeconds(
        resumedAt,
        pickDeadlineAt,
        Math.max(1, remainingSeconds)
      );

      const schedulingVersion = draft.schedulingVersion + 1;
      const serverNow = resumedAt.toISOString();
      const lifecyclePayload: DraftLifecycleEventPayload = {
        status: DraftStatus.LIVE,
        schedulingVersion,
        durationSeconds: clockDurationSeconds,
        serverNow,
        pickStartedAt: resumedAt.toISOString(),
        pickDeadlineAt: pickDeadlineAt.toISOString(),
        pausedRemainingSeconds: null,
      };
      const events = buildCommandEvents('draft:resumed');
      const transition = await draftRepository.transitionDraftClock(tx, {
        draftId,
        leagueId: draft.leagueId,
        currentSchedulingVersion: draft.schedulingVersion,
        expectedStatus: DraftStatus.PAUSED,
        expectedCurrentPick: draft.currentPick,
        status: DraftStatus.LIVE,
        pickStartedAt: resumedAt,
        pickDeadlineAt,
        pausedRemainingSeconds: null,
        clockDurationSeconds,
        events: buildClockTransitionEvents({ events, payload: lifecyclePayload }),
      });
      if (transition.count !== 1) {
        throw new Error('conflict:Draft scheduling changed');
      }
      // The clock is running again. The coach is told unless they heard about this turn just now.
      await tx.notificationDelivery.deleteMany({
        where: {
          channel: 'PUSH',
          eventKey: onTheClockPushKey(draftId, draft.currentPick),
          OR: [
            { status: { not: 'SENT' } },
            { sentAt: { lt: new Date(resumedAt.getTime() - RECENTLY_TOLD_MS) } },
          ],
        },
      });
      await enqueueOnTheClockPush(tx, draft, draft.currentPick);
      const outboxEventIds = transition.events.map((event) => event.id);

      return {
        draftId,
        leagueId: draft.leagueId,
        isComplete: false,
        currentPick: draft.currentPick,
        events,
        publishState: true,
        outboxEventIds,
        data: {
          status: DraftStatus.LIVE,
          resumedAt: resumedAt.toISOString(),
          pickDeadlineAt: pickDeadlineAt.toISOString(),
          schedulingVersion,
        },
      };
    }, START_TRANSACTION_OPTIONS);

    return result;
  }
}

export const draftApplicationService = new DraftApplicationService();
