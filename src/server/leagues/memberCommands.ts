import { DraftStatus, LeagueRole, PickOrder, type Prisma, type PrismaClient } from '@prisma/client';

import { prisma as defaultPrisma } from '@/lib/prisma';
import { buildExternalUserEmail } from '@/lib/externalUserEmail';
import { generateDeterministicMemberId } from '@/lib/memberId';

import { isActivePrismaMembership } from './activeMembership';
import { rotateLeagueInviteCode } from './inviteCode';
import { hasDraftStarted } from './draftStarted';
import { leagueJoinStatus, leagueMaxTeams } from './joinStatus';
import { ACTIVE_SEASON_DRAFT, activeSeasonDraftOf } from '@/server/draft/activeSeasonDraft';
import { placeNewDrafters } from '@/server/draft/domain/draftOrderPlacement';
import { writeDraftOrder } from '@/server/draft/draftOrderWriter';
import { convergeDraftSetupAfterJoin } from '@/server/draft/services/DraftSetupConvergenceService';
import { containsObjectionableWord } from '@/server/moderation/objectionableWords';

import { withdrawPublishedFixture } from './fixtureWithdrawal';
import { inheritDepartedSquad, transferStagedMigrationSlotRoster } from './inheritedSquad';
import { clearBloodsuckerOnDeparture, splitDraftingMembers } from './leagueFormat';
import { invalidatePendingTradesForMember } from './pendingTradeInvalidation';

/**
 * Prisma owns league membership. These commands authorize against the persisted league owner and
 * active membership inside the same transaction that writes, so route code only authenticates.
 */

export type MemberCommandFailureCode =
  | 'league-not-found'
  | 'forbidden'
  | 'member-not-found'
  | 'owner-cannot-be-removed'
  | 'draft-started'
  | 'competition-published';

const TEAM_NAME_NOT_ALLOWED =
  'That team name has a word Statly does not allow. Choose another name.';

export type JoinLeagueFailureCode =
  | 'league-not-found'
  | 'draft-started'
  | 'competition-published'
  | 'league-full'
  | 'already-member'
  | 'team-name-taken'
  | 'team-name-not-allowed'
  | 'slot-already-claimed'
  | 'slot-selection-required';

export type MemberCommandResult<T, Code extends string = MemberCommandFailureCode> =
  { ok: true; data: T } | { ok: false; code: Code; message: string };

export interface MemberCommandInput {
  leagueId: string;
  actorUserId: string;
  targetUserId: string;
}

type CommandClient = Pick<PrismaClient, '$transaction'>;

function fail<T, Code extends string = MemberCommandFailureCode>(
  code: Code,
  message: string
): MemberCommandResult<T, Code> {
  return { ok: false, code, message };
}

async function loadLeagueForCommand(tx: Prisma.TransactionClient, leagueId: string) {
  return tx.league.findUnique({
    where: { id: leagueId },
    select: {
      id: true,
      name: true,
      ownerId: true,
      activeSeasonId: true,
      settings: {
        select: { competitionPublishedAt: true, leagueFormat: true, bloodsuckerMemberId: true },
      },
      members: {
        orderBy: [{ draftSlot: 'asc' }, { joinedAt: 'asc' }],
        select: {
          id: true,
          userId: true,
          teamName: true,
          isActive: true,
          status: true,
          draftSlot: true,
          isCoCommissioner: true,
          joinedAt: true,
          claimedMigrationSlot: { select: { id: true } },
        },
      },
      drafts: {
        ...ACTIVE_SEASON_DRAFT,
        select: {
          id: true,
          status: true,
          startedAt: true,
          lobbyStatus: true,
          _count: { select: { picks: true } },
        },
      },
    },
  });
}

type DraftForRemoval = Parameters<typeof hasDraftStarted>[0];

export { hasDraftStarted };

/**
 * Why a member can no longer be removed or leave, or null while the league is still forming.
 * Publication builds fixtures for every team, so nobody is removed or leaves by choice after it, even
 * when the draft has not started; only a deleted account goes, and that withdraws the fixture (see
 * endMembership). Shared by the command and the commissioner page so both give the same reason.
 */
export function memberRemovalBlock(
  draft: DraftForRemoval,
  competitionPublishedAt: Date | null | undefined
): { code: 'draft-started' | 'competition-published'; message: string } | null {
  if (hasDraftStarted(draft)) {
    return {
      code: 'draft-started',
      message: 'Managers can only be removed before the draft starts.',
    };
  }
  if (competitionPublishedAt) {
    return {
      code: 'competition-published',
      message: 'The season is published, so managers can no longer be removed or leave.',
    };
  }
  return null;
}

/**
 * Takes the League row lock before membership is read (a no-op write on PostgreSQL; SQLite already
 * serializes transactions), so join, remove, transfer and update never interleave. False when the
 * league does not exist.
 */
async function lockLeagueRow(tx: Prisma.TransactionClient, leagueId: string): Promise<boolean> {
  const locked =
    await tx.$executeRaw`UPDATE "League" SET "ownerId" = "ownerId" WHERE "id" = ${leagueId}`;
  return locked > 0;
}

export interface RemovedMember {
  removedUserId: string;
  memberCount: number;
  /** The membership that ended, for the league activity line. */
  member: { id: string; teamName: string };
  /** True when the manager left; false when the owner removed them. */
  left: boolean;
  leftAt: Date;
  /** The league's draft, whose live room the removed member's sockets must leave; null if none. */
  draftId: string | null;
  /** The league's new invite code when the owner removed the member; null when they left. */
  inviteCode: string | null;
}

type LeagueForCommand = NonNullable<Awaited<ReturnType<typeof loadLeagueForCommand>>>;
type LeagueMemberForCommand = LeagueForCommand['members'][number];

/**
 * Ends an active membership and audits it. While the draft has not started, a departing Bloodsucker
 * is cleared, the draft order is rewritten without the member and a published fixture, which names
 * their team, is withdrawn so the league can take a new one; once it has started, the order, slots,
 * format and fixture stay. The caller holds the League row lock.
 */
async function endMembership(
  tx: Prisma.TransactionClient,
  league: LeagueForCommand,
  target: LeagueMemberForCommand,
  input: {
    actorMemberId: string | null;
    payload: Record<string, string | boolean>;
    accountDeleted?: boolean;
  }
): Promise<{ leftAt: Date; remaining: LeagueMemberForCommand[]; fixtureWithdrawn: boolean }> {
  const draft = activeSeasonDraftOf(league);
  const beforeDraft = !hasDraftStarted(draft);
  const leftAt = new Date();
  await tx.leagueMember.update({
    where: { id: target.id },
    data: { isActive: false, status: 'REMOVED', leftAt, ...(beforeDraft && { draftSlot: null }) },
  });
  if (beforeDraft) {
    // An imported team goes back to being unclaimed, so someone else can take it. The invite page
    // names its last coach, which a deleted account must not leave behind.
    await tx.leagueMigrationSlot.updateMany({
      where: { leagueId: league.id, claimedByMemberId: target.id, status: 'CLAIMED' },
      data: {
        status: 'UNCLAIMED',
        claimedByMemberId: null,
        claimedAt: null,
        ...(input.accountDeleted && { placeholderCoach: null }),
      },
    });
  }
  const fixtureWithdrawn = beforeDraft && (await withdrawPublishedFixture(tx, league.id));
  await tx.leagueCompetitionAudit.create({
    data: {
      leagueId: league.id,
      actorMemberId: input.actorMemberId,
      eventType: 'MEMBER_REMOVED',
      payloadJson: {
        memberId: target.id,
        userId: target.userId,
        ...input.payload,
        // Whoever claims the imported team next takes over this team's squad (inheritedSquad.ts).
        ...(beforeDraft &&
          target.claimedMigrationSlot && { migrationSlotId: target.claimedMigrationSlot.id }),
        ...(fixtureWithdrawn && { fixtureWithdrawn }),
      },
    },
  });

  const remaining = league.members
    .filter(isActivePrismaMembership)
    .filter((member) => member.id !== target.id);
  if (beforeDraft) {
    // BR-07: a departing Bloodsucker clears the setting, so the draft blocks until a new one is set.
    await clearBloodsuckerOnDeparture(tx, {
      leagueId: league.id,
      memberId: target.id,
      actorMemberId: input.actorMemberId,
    });
    // BR-09: the Bloodsucker stays out of the order. A departing Bloodsucker was cleared above.
    await writeDraftOrder(tx, {
      draftId: draft?.id ?? null,
      members: remaining,
      settings:
        league.settings?.bloodsuckerMemberId === target.id
          ? { ...league.settings, bloodsuckerMemberId: null }
          : league.settings,
    });
  }
  return { leftAt, remaining, fixtureWithdrawn };
}

/**
 * Removes a member while the league is still forming. Once a draft starts or the competition is
 * published, rosters, fixtures and standings depend on every team, so the member stays. The owner
 * removing someone also issues a new invite code, so they cannot rejoin with the old one; a manager
 * leaving keeps the code.
 */
export async function removeLeagueMember(
  input: MemberCommandInput,
  client: CommandClient = defaultPrisma
): Promise<MemberCommandResult<RemovedMember>> {
  return client.$transaction(async (tx) => {
    if (!(await lockLeagueRow(tx, input.leagueId))) {
      return fail('league-not-found', 'League not found.');
    }
    const league = await loadLeagueForCommand(tx, input.leagueId);
    if (!league) return fail('league-not-found', 'League not found.');

    const isOwner = league.ownerId === input.actorUserId;
    const isSelf = input.actorUserId === input.targetUserId;
    if (!isOwner && !isSelf) {
      return fail('forbidden', 'Only the league owner can remove other members.');
    }
    if (input.targetUserId === league.ownerId) {
      return fail(
        'owner-cannot-be-removed',
        'Transfer ownership before the owner leaves the league.'
      );
    }

    const activeMembers = league.members.filter(isActivePrismaMembership);
    const target = activeMembers.find((member) => member.userId === input.targetUserId);
    if (!target) return fail('member-not-found', 'That manager is not in this league.');

    const draft = activeSeasonDraftOf(league);
    const block = memberRemovalBlock(draft, league.settings?.competitionPublishedAt);
    if (block) return fail(block.code, block.message);

    const { leftAt, remaining } = await endMembership(tx, league, target, {
      actorMemberId:
        activeMembers.find((member) => member.userId === input.actorUserId)?.id ?? null,
      payload: { left: isSelf },
    });
    const inviteCode = isSelf ? null : await rotateLeagueInviteCode(tx, league.id);

    return {
      ok: true,
      data: {
        removedUserId: input.targetUserId,
        memberCount: remaining.length,
        member: { id: target.id, teamName: target.teamName },
        left: isSelf,
        leftAt,
        draftId: draft?.id ?? null,
        inviteCode,
      },
    };
  });
}

export type UpdateMemberFailureCode =
  | 'league-not-found'
  | 'forbidden'
  | 'member-not-found'
  | 'team-name-taken'
  | 'team-name-not-allowed';

export interface UpdateLeagueMemberInput extends MemberCommandInput {
  teamName?: string;
  /** 'admin' makes the member a co-commissioner and 'member' removes that; only the owner may. */
  role?: string;
}

export interface UpdatedLeagueMember {
  userId: string;
  teamName: string;
  role: 'owner' | 'admin' | 'member';
}

/**
 * Renames a team (the owner or the member themselves) and toggles co-commissioner (the owner only).
 * Ownership itself only changes through transferLeagueOwnership.
 */
export async function updateLeagueMember(
  input: UpdateLeagueMemberInput,
  client: CommandClient = defaultPrisma
): Promise<MemberCommandResult<UpdatedLeagueMember, UpdateMemberFailureCode>> {
  return client.$transaction(async (tx) => {
    if (!(await lockLeagueRow(tx, input.leagueId))) {
      return fail('league-not-found', 'League not found.');
    }
    const league = await tx.league.findUnique({
      where: { id: input.leagueId },
      select: {
        id: true,
        ownerId: true,
        members: {
          select: {
            id: true,
            userId: true,
            teamName: true,
            isActive: true,
            status: true,
            isCoCommissioner: true,
          },
        },
        migrationSlots: {
          where: { status: 'UNCLAIMED' },
          select: { teamName: true },
        },
      },
    });
    if (!league) return fail('league-not-found', 'League not found.');

    const isOwner = league.ownerId === input.actorUserId;
    if (!isOwner && input.actorUserId !== input.targetUserId) {
      return fail('forbidden', 'Only the league owner can change another team.');
    }

    const activeMembers = league.members.filter(isActivePrismaMembership);
    const target = activeMembers.find((member) => member.userId === input.targetUserId);
    if (!target) return fail('member-not-found', 'That manager is not in this league.');

    const data: { teamName?: string; isCoCommissioner?: boolean } = {};
    const teamName = input.teamName?.trim();
    // An unchanged name is not a rename, so a team that already shares its name can save other changes.
    if (teamName && teamName !== target.teamName.trim()) {
      if (containsObjectionableWord(teamName)) {
        return fail('team-name-not-allowed', TEAM_NAME_NOT_ALLOWED);
      }
      const taken = activeMembers.some(
        (member) =>
          member.id !== target.id && member.teamName.trim().toLowerCase() === teamName.toLowerCase()
      );
      if (taken) return fail('team-name-taken', 'Team name already taken');
      const reservedByUnclaimedSlot = league.migrationSlots.some(
        (slot) => slot.teamName.trim().toLowerCase() === teamName.toLowerCase()
      );
      if (reservedByUnclaimedSlot) {
        return fail('team-name-taken', 'That team name is reserved for an unclaimed imported team');
      }
      data.teamName = teamName;
    }

    const targetIsOwner = target.userId === league.ownerId;
    if (isOwner && !targetIsOwner && (input.role === 'admin' || input.role === 'member')) {
      data.isCoCommissioner = input.role === 'admin';
    }

    const updated = Object.keys(data).length
      ? await tx.leagueMember.update({
          where: { id: target.id },
          data,
          select: { userId: true, teamName: true, isCoCommissioner: true },
        })
      : target;

    return {
      ok: true,
      data: {
        userId: updated.userId,
        teamName: updated.teamName,
        role: targetIsOwner ? 'owner' : updated.isCoCommissioner ? 'admin' : 'member',
      },
    };
  });
}

/** Hands the league to another active member; the previous owner stays on as a manager. */
export async function transferLeagueOwnership(
  input: MemberCommandInput,
  client: CommandClient = defaultPrisma
): Promise<MemberCommandResult<{ ownerUserId: string }>> {
  return client.$transaction(async (tx) => {
    if (!(await lockLeagueRow(tx, input.leagueId))) {
      return fail('league-not-found', 'League not found.');
    }
    const league = await loadLeagueForCommand(tx, input.leagueId);
    if (!league) return fail('league-not-found', 'League not found.');
    if (league.ownerId !== input.actorUserId) {
      return fail('forbidden', 'Only the league owner can transfer ownership.');
    }

    const activeMembers = league.members.filter(isActivePrismaMembership);
    const target = activeMembers.find((member) => member.userId === input.targetUserId);
    if (!target || input.targetUserId === input.actorUserId) {
      return fail('member-not-found', 'Choose another manager in this league.');
    }

    await tx.league.update({
      where: { id: league.id },
      data: { ownerId: input.targetUserId },
    });
    await tx.leagueMember.updateMany({
      where: { leagueId: league.id, userId: input.actorUserId },
      data: { role: LeagueRole.MANAGER },
    });
    await tx.leagueMember.update({ where: { id: target.id }, data: { role: LeagueRole.OWNER } });
    await tx.leagueCompetitionAudit.create({
      data: {
        leagueId: league.id,
        actorMemberId:
          activeMembers.find((member) => member.userId === input.actorUserId)?.id ?? null,
        eventType: 'OWNERSHIP_TRANSFERRED',
        payloadJson: {
          fromUserId: input.actorUserId,
          toUserId: input.targetUserId,
          toMemberId: target.id,
        },
      },
    });

    return { ok: true, data: { ownerUserId: input.targetUserId } };
  });
}

export interface DeletedAccountDeparture {
  /** The membership whose end withdrew the league's published fixture; null when none was. */
  fixtureWithdrawn: { memberId: string; at: Date } | null;
}

/**
 * Takes an account that is being deleted out of one league, inside the deletion's transaction. A
 * draft that has started and not finished refuses before anything is written: the team holds turns
 * nobody would take, and the order cannot change mid-draft. Otherwise the membership ends (see
 * endMembership), the team's open trades close, and a league the account owned passes to an active co-commissioner, else the
 * active manager who joined first (ties by user id), so someone can still run it. A league with
 * nobody else active keeps its owner. A withdrawn fixture is returned, so the caller can tell the
 * league once the deletion has committed.
 */
export async function removeDeletedAccountFromLeague(
  tx: Prisma.TransactionClient,
  input: { leagueId: string; userId: string }
): Promise<MemberCommandResult<DeletedAccountDeparture, 'draft-running'>> {
  const nothingEnded = { ok: true, data: { fixtureWithdrawn: null } } as const;
  if (!(await lockLeagueRow(tx, input.leagueId))) return nothingEnded;
  const league = await loadLeagueForCommand(tx, input.leagueId);
  if (!league) return nothingEnded;

  const draft = activeSeasonDraftOf(league);
  if (hasDraftStarted(draft) && draft?.status !== DraftStatus.COMPLETED) {
    return fail(
      'draft-running',
      `Your draft in ${league.name} is under way. You can delete your account once it finishes.`
    );
  }

  const activeMembers = league.members.filter(isActivePrismaMembership);
  const target = activeMembers.find((member) => member.userId === input.userId);
  const ended = target
    ? await endMembership(tx, league, target, {
        actorMemberId: target.id,
        payload: { left: true, reason: 'ACCOUNT_DELETED' },
        accountDeleted: true,
      })
    : null;
  // Trades belong to a season, so a league without one has none; that never stops a deletion.
  if (target && ended && league.activeSeasonId) {
    await invalidatePendingTradesForMember(tx, {
      leagueId: league.id,
      seasonId: league.activeSeasonId,
      memberId: target.id,
      now: ended.leftAt,
    });
  }
  const remaining = ended?.remaining ?? activeMembers;
  const departed = {
    ok: true,
    data: {
      fixtureWithdrawn:
        target && ended?.fixtureWithdrawn ? { memberId: target.id, at: ended.leftAt } : null,
    },
  } as const;

  if (league.ownerId !== input.userId) return departed;
  const [heir] = [...remaining].sort(
    (a, b) =>
      Number(b.isCoCommissioner) - Number(a.isCoCommissioner) ||
      a.joinedAt.getTime() - b.joinedAt.getTime() ||
      (a.userId < b.userId ? -1 : 1)
  );
  if (!heir) return departed;

  await tx.league.update({ where: { id: league.id }, data: { ownerId: heir.userId } });
  await tx.leagueMember.updateMany({
    where: { leagueId: league.id, userId: input.userId },
    data: { role: LeagueRole.MANAGER },
  });
  await tx.leagueMember.update({ where: { id: heir.id }, data: { role: LeagueRole.OWNER } });
  await tx.leagueCompetitionAudit.create({
    data: {
      leagueId: league.id,
      actorMemberId: target?.id ?? null,
      eventType: 'OWNERSHIP_TRANSFERRED',
      payloadJson: {
        fromUserId: input.userId,
        toUserId: heir.userId,
        toMemberId: heir.id,
        reason: 'ACCOUNT_DELETED',
      },
    },
  });
  return departed;
}

export interface JoinLeagueInput {
  leagueId: string;
  userId: string;
  teamName?: string;
  /** The code the joiner used, checked again under the league lock in case it was just changed. */
  inviteCode?: string;
  /** Optional imported team slot being claimed by the joining manager. */
  migrationSlotId?: string;
}

export interface JoinedLeagueMember {
  id: string;
  leagueId: string;
  userId: string;
  role: 'owner' | 'member';
  teamName: string;
  joinedAt: string;
  isActive: true;
}

export interface JoinLeagueData {
  member: JoinedLeagueMember;
  memberCount: number;
  /** The place taken at the join. A random draft made by this join then shuffles everyone. */
  draftSlot: number;
  league: { id: string; name: string; inviteCode: string; draftDate: string | null };
}

/** Resolves an invite code to the Prisma league that owns it, or `null` for a legacy league. */
export async function findPrismaLeagueIdByInviteCode(
  inviteCode: string,
  client: Pick<PrismaClient, 'league'> = defaultPrisma
): Promise<string | null> {
  const league = await client.league.findUnique({ where: { inviteCode }, select: { id: true } });
  return league?.id ?? null;
}

// The default "<league> Team n" for a joiner, counting up from their slot. Removing a member frees a
// number but keeps the others' names, so the slot alone can repeat a name an active member still holds.
function nextDefaultTeamName(
  leagueName: string,
  activeMembers: ReadonlyArray<{ teamName: string }>,
  startingNumber: number
): string {
  const taken = new Set(activeMembers.map((member) => member.teamName.trim().toLowerCase()));
  let number = startingNumber;
  while (taken.has(`${leagueName} Team ${number}`.toLowerCase())) number += 1;
  return `${leagueName} Team ${number}`;
}

/** Adds a manager to a league (`addManager`), then makes its draft if a start time was waiting. */
export async function joinLeague(
  input: JoinLeagueInput,
  client: CommandClient = defaultPrisma
): Promise<MemberCommandResult<JoinLeagueData, JoinLeagueFailureCode>> {
  const result = await addManager(input, client);
  if (result.ok) {
    const { id: leagueId, draftDate } = result.data.league;
    await convergeDraftSetupAfterJoin({
      client,
      leagueId,
      startAt: draftDate ? new Date(draftDate) : null,
    });
  }
  return result;
}

/**
 * Adds a manager to a league that is still forming: before its draft starts and before its
 * competition is published (again, if a departure withdrew its fixture). The league row is locked
 * before membership is read, so concurrent joins queue behind each other and cannot both take the last
 * slot, and a join that waits for publication sees it. Someone already in the league is told so before
 * anything else, since a closed league does not concern them. A league whose every coach has deleted
 * their account has nobody to run it, so the next to join becomes its owner.
 */
async function addManager(
  input: JoinLeagueInput,
  client: CommandClient
): Promise<MemberCommandResult<JoinLeagueData, JoinLeagueFailureCode>> {
  return client.$transaction(async (tx) => {
    // A concurrent join, remove or transfer waits here and then sees this one.
    if (!(await lockLeagueRow(tx, input.leagueId)))
      return fail('league-not-found', 'League not found.');

    const league = await tx.league.findUnique({
      where: { id: input.leagueId },
      select: {
        id: true,
        name: true,
        inviteCode: true,
        ownerId: true,
        activeSeasonId: true,
        settings: {
          select: {
            maxTeams: true,
            keeperCount: true,
            keeperLockAt: true,
            timeZone: true,
            startAt: true,
            pickOrder: true,
            leagueFormat: true,
            bloodsuckerMemberId: true,
            competitionStatus: true,
            competitionPublishedAt: true,
          },
        },
        members: {
          orderBy: [{ draftSlot: 'asc' }, { joinedAt: 'asc' }],
          select: {
            id: true,
            userId: true,
            teamName: true,
            isActive: true,
            status: true,
            draftSlot: true,
            leftAt: true,
          },
        },
        migrationSlots: {
          where: { status: { not: 'REMOVED' } },
          select: {
            id: true,
            teamName: true,
            status: true,
          },
        },
        drafts: {
          ...ACTIVE_SEASON_DRAFT,
          select: {
            id: true,
            status: true,
            startedAt: true,
            lobbyStatus: true,
            _count: { select: { picks: true } },
          },
        },
      },
    });
    if (!league) return fail('league-not-found', 'League not found.');
    if (input.inviteCode && input.inviteCode !== league.inviteCode) {
      return fail('league-not-found', 'League not found.');
    }

    const activeMembers = league.members.filter(isActivePrismaMembership);
    if (activeMembers.some((member) => member.userId === input.userId)) {
      return fail('already-member', `You are already in ${league.name}.`);
    }

    const draft = activeSeasonDraftOf(league);
    const joinStatus = leagueJoinStatus({
      draft,
      settings: league.settings,
      activeMemberCount: activeMembers.length,
    });
    if (joinStatus === 'draft_started') {
      return fail('draft-started', 'League is no longer accepting new members');
    }
    if (joinStatus === 'competition_published') {
      return fail(
        'competition-published',
        "This league's fixtures are already set, so it isn't taking new teams."
      );
    }
    if (joinStatus === 'full') return fail('league-full', 'League is full');

    const unclaimedSlots = league.migrationSlots.filter((slot) => slot.status === 'UNCLAIMED');

    let targetSlot: (typeof unclaimedSlots)[number] | null = null;
    if (input.migrationSlotId) {
      targetSlot = unclaimedSlots.find((slot) => slot.id === input.migrationSlotId) ?? null;
      if (!targetSlot) {
        return fail(
          'slot-already-claimed',
          'That team has already been claimed. Pick another open team or ask your commissioner.'
        );
      }
    } else {
      const requestedClean = input.teamName?.trim().toLowerCase();
      if (requestedClean) {
        targetSlot =
          unclaimedSlots.find((slot) => slot.teamName.trim().toLowerCase() === requestedClean) ??
          null;
      }
      if (
        !targetSlot &&
        activeMembers.length + unclaimedSlots.length >= leagueMaxTeams(league.settings)
      ) {
        return fail(
          'slot-selection-required',
          'All remaining spots in this league are reserved for imported teams. Pick your team from the list.'
        );
      }
    }

    const draftSlot = activeMembers.length + 1;
    const teamName =
      input.teamName?.trim() ||
      targetSlot?.teamName.trim() ||
      nextDefaultTeamName(league.name, activeMembers, draftSlot);
    if (containsObjectionableWord(teamName)) {
      return fail('team-name-not-allowed', TEAM_NAME_NOT_ALLOWED);
    }
    const normalizedTeamName = teamName.toLowerCase();
    if (
      activeMembers.some((member) => member.teamName.trim().toLowerCase() === normalizedTeamName)
    ) {
      return fail('team-name-taken', 'Team name already taken');
    }
    if (
      unclaimedSlots.some(
        (slot) =>
          slot.id !== targetSlot?.id && slot.teamName.trim().toLowerCase() === normalizedTeamName
      )
    ) {
      return fail('team-name-taken', 'That team name is reserved for an unclaimed imported team');
    }

    await tx.user.upsert({
      where: { id: input.userId },
      update: {},
      create: {
        id: input.userId,
        email: buildExternalUserEmail(input.userId),
        passwordHash: 'firebase-auth',
        displayName: teamName,
        timeZone: league.settings?.timeZone ?? 'Australia/Melbourne',
      },
    });

    const joinedAt = new Date();
    const takesOver = activeMembers.length === 0;
    const membership = {
      role: takesOver ? LeagueRole.OWNER : LeagueRole.MANAGER,
      teamName,
      draftSlot,
      joinedAt,
      isActive: true,
      status: 'ACTIVE' as const,
      leftAt: null,
      isCoCommissioner: false,
    };
    // A manager who was removed rejoins on their retained history row, as a plain manager.
    const previous = league.members.find((member) => member.userId === input.userId);
    const member = previous
      ? await tx.leagueMember.update({ where: { id: previous.id }, data: membership })
      : await tx.leagueMember.create({
          data: {
            id: generateDeterministicMemberId(league.id, input.userId),
            leagueId: league.id,
            userId: input.userId,
            ...membership,
          },
        });

    if (takesOver) {
      await tx.league.update({ where: { id: league.id }, data: { ownerId: input.userId } });
      await tx.leagueMember.updateMany({
        where: { leagueId: league.id, role: LeagueRole.OWNER, id: { not: member.id } },
        data: { role: LeagueRole.MANAGER },
      });
      await tx.leagueCompetitionAudit.create({
        data: {
          leagueId: league.id,
          actorMemberId: member.id,
          eventType: 'OWNERSHIP_TRANSFERRED',
          payloadJson: {
            fromUserId: league.ownerId,
            toUserId: input.userId,
            toMemberId: member.id,
            reason: 'LEAGUE_HAD_NO_MEMBERS',
          },
        },
      });
    }

    let transferredStagedCount = 0;
    if (targetSlot) {
      // Read as unclaimed under the League row lock, which every slot writer takes.
      await tx.leagueMigrationSlot.update({
        where: { id: targetSlot.id },
        data: { status: 'CLAIMED', claimedByMemberId: member.id, claimedAt: joinedAt },
      });
      transferredStagedCount = await transferStagedMigrationSlotRoster(tx, {
        leagueId: league.id,
        seasonId: league.activeSeasonId,
        migrationSlotId: targetSlot.id,
        joiner: { id: member.id, teamName },
      });
    }

    if (transferredStagedCount === 0) {
      await inheritDepartedSquad(tx, {
        leagueId: league.id,
        seasonId: league.activeSeasonId,
        joiner: { id: member.id, teamName },
        departed: league.members.filter((candidate) => !isActivePrismaMembership(candidate)),
        claimedSlotId: targetSlot?.id ?? null,
        unclaimedSlotIds: unclaimedSlots.map((slot) => slot.id),
        keeperCount: league.settings?.keeperCount ?? 0,
        keeperLockAt: league.settings?.keeperLockAt ?? null,
        now: joinedAt,
      });
    }

    // The new member takes a random place in a random draft order and drafts last in a manual one.
    // With no draft yet they go last: creating a random draft shuffles everyone. BR-09: a Bloodsucker
    // stays out of the order, after the drafters.
    const { drafters, bloodsucker } = splitDraftingMembers(activeMembers, league.settings);
    const order = placeNewDrafters(
      drafters,
      [member],
      draft && league.settings ? league.settings.pickOrder : PickOrder.MANUAL
    );
    await writeDraftOrder(tx, {
      draftId: draft?.id ?? null,
      members: bloodsucker ? [...order, bloodsucker] : order,
      settings: league.settings,
    });

    return {
      ok: true,
      data: {
        member: {
          id: member.id,
          leagueId: league.id,
          userId: input.userId,
          role: takesOver ? 'owner' : 'member',
          teamName,
          joinedAt: joinedAt.toISOString(),
          isActive: true,
        },
        memberCount: draftSlot,
        draftSlot: order.indexOf(member) + 1,
        league: {
          id: league.id,
          name: league.name,
          inviteCode: league.inviteCode,
          draftDate: league.settings?.startAt?.toISOString() ?? null,
        },
      },
    };
  });
}

export type RemoveMigrationSlotFailureCode =
  | 'league-not-found'
  | 'forbidden'
  | 'draft-started'
  | 'competition-published'
  | 'slot-not-found'
  | 'slot-already-claimed';

export async function removeLeagueMigrationSlot(
  input: { leagueId: string; actorUserId: string; slotId: string },
  client: CommandClient = defaultPrisma
): Promise<MemberCommandResult<{ slotId: string }, RemoveMigrationSlotFailureCode>> {
  return client.$transaction(async (tx) => {
    if (!(await lockLeagueRow(tx, input.leagueId))) {
      return fail('league-not-found', 'League not found.');
    }
    const league = await tx.league.findUnique({
      where: { id: input.leagueId },
      select: {
        id: true,
        ownerId: true,
        settings: { select: { competitionPublishedAt: true } },
        drafts: {
          ...ACTIVE_SEASON_DRAFT,
          select: {
            id: true,
            status: true,
            startedAt: true,
            lobbyStatus: true,
            _count: { select: { picks: true } },
          },
        },
      },
    });
    if (!league) return fail('league-not-found', 'League not found.');
    if (league.ownerId !== input.actorUserId) {
      return fail('forbidden', 'Only the league owner can remove unclaimed imported teams.');
    }

    const draft = activeSeasonDraftOf(league);
    const block = memberRemovalBlock(draft, league.settings?.competitionPublishedAt);
    if (block) return fail(block.code, block.message);

    const slot = await tx.leagueMigrationSlot.findFirst({
      where: { id: input.slotId, leagueId: league.id },
      select: { id: true, status: true },
    });
    if (!slot || slot.status === 'REMOVED') {
      return fail('slot-not-found', 'That imported team slot no longer exists.');
    }
    if (slot.status === 'CLAIMED') {
      return fail(
        'slot-already-claimed',
        'That team has already been claimed. Remove its manager instead.'
      );
    }

    await tx.leaguePriorRosterPlayer?.deleteMany?.({
      where: { leagueId: league.id, migrationSlotId: slot.id },
    });

    await tx.leagueMigrationSlot.update({
      where: { id: slot.id },
      data: { status: 'REMOVED' },
    });

    return { ok: true, data: { slotId: slot.id } };
  });
}
