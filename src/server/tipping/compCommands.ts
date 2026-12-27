import { randomInt } from 'node:crypto';

import type { Prisma, PrismaClient, TippingMissedTipRule } from '@prisma/client';

import { prisma } from '@/lib/prisma';
import { isPrismaUniqueViolation } from '@/lib/prismaErrors';

import { clearOpenCompTips } from './compTips';
import { compSeason, isCompSeasonOver, loadSeasonFixture } from './fixture';
import { ACCOUNT_DELETED, ensureAccountRow } from '@/server/account/accountRow';

const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const TIPPING_INVITE_CODE_LENGTH = 8;
/** Comps one owner can run in a single season. Earlier seasons' comps do not count. */
export const MAX_COMPS_OWNED = 10;
export const MAX_COMP_MEMBERS = 500;
export const MISSED_TIP_RULES: readonly TippingMissedTipRule[] = ['AWAY', 'HOME', 'NONE'];

export type CompCommandCode =
  | 'invalid-input'
  | 'not-found'
  | 'not-owner'
  | 'already-member'
  | 'comp-full'
  | 'too-many-comps'
  | 'rules-locked'
  | 'owner-cannot-leave'
  | 'not-member'
  | 'season-not-over'
  | 'season-over'
  | 'name-taken'
  | 'already-renewed'
  | 'comp-renewed'
  | 'account-deleted';

export type CompCommandResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      code: CompCommandCode;
      message: string;
      /** Only with `already-member`: the comp the caller is in, so the page can link to it. */
      compId?: string;
    };

type CompClient = Pick<
  PrismaClient,
  '$transaction' | 'tippingComp' | 'tippingCompMember' | 'aflMatch' | 'aflMatchResult'
>;

function fail(
  code: CompCommandCode,
  message: string
): { ok: false; code: CompCommandCode; message: string } {
  return { ok: false, code, message };
}

export function generateTippingInviteCode(): string {
  let code = '';
  for (let i = 0; i < TIPPING_INVITE_CODE_LENGTH; i += 1) {
    code += INVITE_ALPHABET[randomInt(0, INVITE_ALPHABET.length)];
  }
  return code;
}

/** Keeps letters and digits, upper-cased, so a pasted link or a spaced code still matches. */
export function normalizeTippingInviteCode(raw: string): string {
  const fromLink = /[?&]code=([^&#]+)/.exec(raw)?.[1] ?? raw;
  return fromLink.replace(/[^a-z0-9]/gi, '').toUpperCase();
}

function cleanName(raw: unknown, max: number): string | null {
  if (typeof raw !== 'string') return null;
  const name = raw.replace(/\s+/g, ' ').trim();
  return name.length >= 1 && name.length <= max ? name : null;
}

/**
 * Serialises comp creation per owner, so two creates or renews at the same moment cannot both pass
 * the per-season cap. Account deletion takes it too, so a comp made at that moment is not left behind.
 * Held until the transaction ends. It comes after a comp's row lock and before the User row.
 */
async function lockOwner(tx: Prisma.TransactionClient, userId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`tipping-comp-owner:${userId}`}))`;
}

async function countOwnedInSeason(tx: Prisma.TransactionClient, userId: string, season: number) {
  return tx.tippingComp.count({ where: { ownerId: userId, season } });
}

function tooManyComps(season: number) {
  return fail('too-many-comps', `You can run up to ${MAX_COMPS_OWNED} comps in ${season}.`);
}

/** Rules lock once the comp's season has a live match that has started, so results cannot be re-scored. */
async function rulesLocked(client: Pick<PrismaClient, 'aflMatch'>, season: number, now: Date) {
  const fixture = await loadSeasonFixture(season, client);
  return fixture.some((match) => match.startTimeUtc.getTime() <= now.getTime());
}

export interface CompRulesInput {
  missedTip?: unknown;
  perfectRoundBonus?: unknown;
  jokerEnabled?: unknown;
}

function parseRules(input: CompRulesInput):
  | {
      ok: true;
      missedTip?: TippingMissedTipRule;
      perfectRoundBonus?: number;
      jokerEnabled?: boolean;
    }
  | { ok: false } {
  const out: {
    missedTip?: TippingMissedTipRule;
    perfectRoundBonus?: number;
    jokerEnabled?: boolean;
  } = {};
  if (input.missedTip !== undefined) {
    if (!MISSED_TIP_RULES.includes(input.missedTip as TippingMissedTipRule)) return { ok: false };
    out.missedTip = input.missedTip as TippingMissedTipRule;
  }
  if (input.perfectRoundBonus !== undefined) {
    const bonus = input.perfectRoundBonus;
    if (typeof bonus !== 'number' || !Number.isInteger(bonus) || bonus < 0 || bonus > 9) {
      return { ok: false };
    }
    out.perfectRoundBonus = bonus;
  }
  if (input.jokerEnabled !== undefined) {
    if (typeof input.jokerEnabled !== 'boolean') return { ok: false };
    out.jokerEnabled = input.jokerEnabled;
  }
  return { ok: true, ...out };
}

export async function createTippingComp(
  input: {
    userId: string;
    name: unknown;
    displayName: unknown;
    now?: Date;
    /** Pick this comp's tips apart from the usual ones. Off unless it is true. */
    ownTips?: unknown;
    /** Defaults to the season tipping is on; tests pin it. */
    season?: number;
  } & CompRulesInput,
  client: CompClient = prisma
): Promise<CompCommandResult<{ id: string; inviteCode: string; season: number }>> {
  const name = cleanName(input.name, 60);
  const displayName = cleanName(input.displayName, 40);
  if (!name) return fail('invalid-input', 'Give the comp a name of up to 60 characters.');
  if (!displayName)
    return fail('invalid-input', 'Give yourself a tipping name of up to 40 characters.');
  const rules = parseRules(input);
  if (!rules.ok) return fail('invalid-input', 'Choose a missed-tip rule and a bonus from 0 to 9.');

  const now = input.now ?? new Date();
  const season = input.season ?? (await compSeason(now, client));

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const inviteCode = generateTippingInviteCode();
    try {
      return await client.$transaction(async (tx) => {
        await lockOwner(tx, input.userId);
        if ((await countOwnedInSeason(tx, input.userId, season)) >= MAX_COMPS_OWNED) {
          return tooManyComps(season);
        }
        if (!(await ensureAccountRow(tx, input.userId, displayName))) return ACCOUNT_DELETED;
        const created = await tx.tippingComp.create({
          data: {
            name,
            inviteCode,
            ownerId: input.userId,
            season,
            missedTip: rules.missedTip ?? 'NONE',
            perfectRoundBonus: rules.perfectRoundBonus ?? 0,
            jokerEnabled: rules.jokerEnabled ?? false,
          },
        });
        await tx.tippingCompMember.create({
          data: {
            compId: created.id,
            userId: input.userId,
            displayName,
            ownTips: input.ownTips === true,
          },
        });
        return {
          ok: true as const,
          data: { id: created.id, inviteCode: created.inviteCode, season: created.season },
        };
      });
    } catch (error) {
      if (!isPrismaUniqueViolation(error)) throw error;
    }
  }
  throw new Error('Could not reserve a unique tipping invite code');
}

export async function joinTippingComp(
  input: { userId: string; code: unknown; displayName: unknown; ownTips?: unknown; now?: Date },
  client: CompClient = prisma
): Promise<CompCommandResult<{ id: string; name: string }>> {
  const code = typeof input.code === 'string' ? normalizeTippingInviteCode(input.code) : '';
  const displayName = cleanName(input.displayName, 40);
  if (code.length !== TIPPING_INVITE_CODE_LENGTH) {
    return fail(
      'invalid-input',
      `Comp codes are ${TIPPING_INVITE_CODE_LENGTH} letters and numbers.`
    );
  }
  if (!displayName)
    return fail('invalid-input', 'Give yourself a tipping name of up to 40 characters.');

  return client.$transaction(async (tx) => {
    const comp = await tx.tippingComp.findUnique({ where: { inviteCode: code } });
    if (!comp) return fail('not-found', 'No comp uses that code. Check it with whoever sent it.');
    // Lock the comp row so the member cap holds against joins at the same moment, and re-check
    // the code under the lock in case the owner just issued a new one.
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "TippingComp" WHERE "id" = ${comp.id} AND "inviteCode" = ${code} FOR UPDATE`;
    if (locked.length === 0) {
      return fail('not-found', 'No comp uses that code. Check it with whoever sent it.');
    }
    const existing = await tx.tippingCompMember.findUnique({
      where: { compId_userId: { compId: comp.id, userId: input.userId } },
    });
    if (existing) {
      return { ...fail('already-member', `You are already in ${comp.name}.`), compId: comp.id };
    }
    // A renewed comp's code is retired: it must not let anyone (a removed tipster included) into
    // the renewal, which has its own code.
    const renewal = await tx.tippingComp.findUnique({
      where: { renewedFromCompId: comp.id },
      select: { season: true },
    });
    if (renewal) {
      return fail(
        'comp-renewed',
        `${comp.name} continues in ${renewal.season}. Ask the owner for the new code.`
      );
    }
    const members = await tx.tippingCompMember.count({ where: { compId: comp.id } });
    if (members >= MAX_COMP_MEMBERS) {
      return fail(
        'comp-full',
        `${comp.name} has ${MAX_COMP_MEMBERS} tipsters, the most a comp holds.`
      );
    }
    // Tips belong to the account, so somebody joining now could take first place off the winner.
    if (await isCompSeasonOver(comp.season, input.now, tx)) {
      return fail('season-over', `${comp.name} finished with the ${comp.season} season.`);
    }
    if (!(await ensureAccountRow(tx, input.userId, displayName))) return ACCOUNT_DELETED;
    await tx.tippingCompMember.create({
      data: {
        compId: comp.id,
        userId: input.userId,
        displayName,
        ownTips: input.ownTips === true,
      },
    });
    // Someone back in a comp they left starts on their usual tips again.
    await clearOpenCompTips(tx, {
      userId: input.userId,
      compId: comp.id,
      fixture: await loadSeasonFixture(comp.season, tx),
    });
    return { ok: true as const, data: { id: comp.id, name: comp.name } };
  });
}

/** Changes the caller's own name in one comp. Their account name and other comps keep theirs. */
export async function renameTippingMember(
  input: { userId: string; compId: string; displayName: unknown },
  client: Pick<PrismaClient, 'tippingCompMember'> = prisma
): Promise<CompCommandResult<{ displayName: string }>> {
  const displayName = cleanName(input.displayName, 40);
  if (!displayName)
    return fail('invalid-input', 'Give yourself a tipping name of up to 40 characters.');
  const taken = await client.tippingCompMember.findFirst({
    where: {
      compId: input.compId,
      userId: { not: input.userId },
      displayName: { equals: displayName, mode: 'insensitive' },
      comp: { members: { some: { userId: input.userId } } },
    },
    select: { id: true },
  });
  if (taken) return fail('name-taken', `Somebody in this comp is already called ${displayName}.`);
  const renamed = await client.tippingCompMember.updateMany({
    where: { compId: input.compId, userId: input.userId },
    data: { displayName },
  });
  // The same answer as no comp at all, so a guessed id reveals nothing.
  if (renamed.count === 0) return fail('not-found', 'Comp not found.');
  return { ok: true, data: { displayName } };
}

/**
 * Lets the caller pick this comp's tips apart from their usual ones, or puts them back on their usual
 * tips. Matches that have started keep the tips they had either way.
 */
export async function setOwnTippingTips(
  input: { userId: string; compId: string; ownTips: unknown },
  client: CompClient = prisma
): Promise<CompCommandResult<{ ownTips: boolean }>> {
  const { userId, compId, ownTips } = input;
  if (typeof ownTips !== 'boolean') {
    return fail('invalid-input', 'Choose your usual tips or different tips for this comp.');
  }
  return client.$transaction(async (tx) => {
    // The comp before the User row, as saving its tips does, so no save lands between the switch and
    // the clear and an account deletion cannot deadlock with this.
    const comp = await tx.$queryRaw<{ season: number }[]>`
      SELECT "season" FROM "TippingComp" WHERE "id" = ${compId} FOR KEY SHARE`;
    if (comp.length === 0) return fail('not-found', 'Comp not found.');
    if (!(await ensureAccountRow(tx, userId, 'Tipster'))) return ACCOUNT_DELETED;
    const changed = await tx.tippingCompMember.updateMany({
      where: { compId, userId },
      data: { ownTips },
    });
    // The same answer as no comp at all, so a guessed id reveals nothing.
    if (changed.count === 0) return fail('not-found', 'Comp not found.');
    if (!ownTips) {
      const fixture = await loadSeasonFixture(comp[0].season, tx);
      await clearOpenCompTips(tx, { userId, compId, fixture });
    }
    return { ok: true as const, data: { ownTips } };
  });
}

export async function updateTippingComp(
  input: { userId: string; compId: string; name?: unknown; now?: Date } & CompRulesInput,
  client: CompClient = prisma
): Promise<CompCommandResult<{ id: string }>> {
  const comp = await client.tippingComp.findUnique({ where: { id: input.compId } });
  if (!comp) return fail('not-found', 'Comp not found.');
  if (comp.ownerId !== input.userId) return fail('not-owner', 'Only the comp owner can change it.');

  const name = input.name === undefined ? undefined : cleanName(input.name, 60);
  if (name === null) return fail('invalid-input', 'Give the comp a name of up to 60 characters.');
  const rules = parseRules(input);
  if (!rules.ok) return fail('invalid-input', 'Choose a missed-tip rule and a bonus from 0 to 9.');
  const changesRules =
    (rules.missedTip !== undefined && rules.missedTip !== comp.missedTip) ||
    (rules.perfectRoundBonus !== undefined && rules.perfectRoundBonus !== comp.perfectRoundBonus) ||
    (rules.jokerEnabled !== undefined && rules.jokerEnabled !== comp.jokerEnabled);
  if (changesRules && (await rulesLocked(client, comp.season, input.now ?? new Date()))) {
    return fail(
      'rules-locked',
      `Scoring rules for ${comp.season} are locked now that the season has started.`
    );
  }

  await client.tippingComp.update({
    where: { id: comp.id },
    data: {
      ...(name ? { name } : {}),
      ...(rules.missedTip ? { missedTip: rules.missedTip } : {}),
      ...(rules.perfectRoundBonus !== undefined
        ? { perfectRoundBonus: rules.perfectRoundBonus }
        : {}),
      ...(rules.jokerEnabled !== undefined ? { jokerEnabled: rules.jokerEnabled } : {}),
    },
  });
  return { ok: true, data: { id: comp.id } };
}

/**
 * Locks every comp an account owns or is in, for its deletion. In id order, so two deletions lock
 * shared comps in the same order. The comps are read again once its creates and renewals are done.
 */
export async function lockCompsOf(tx: Prisma.TransactionClient, userId: string): Promise<void> {
  const lockAll = () => tx.$queryRaw`
    SELECT "id" FROM "TippingComp"
     WHERE "ownerId" = ${userId}
        OR "id" IN (SELECT "compId" FROM "TippingCompMember" WHERE "userId" = ${userId})
     ORDER BY "id" FOR UPDATE`;
  await lockAll();
  await lockOwner(tx, userId);
  await lockAll();
}

async function lockComp(tx: Prisma.TransactionClient, compId: string): Promise<boolean> {
  const locked = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "TippingComp" WHERE "id" = ${compId} FOR UPDATE`;
  return locked.length > 0;
}

async function pickUnusedInviteCode(tx: Prisma.TransactionClient): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const inviteCode = generateTippingInviteCode();
    const clash = await tx.tippingComp.findUnique({ where: { inviteCode }, select: { id: true } });
    if (!clash) return inviteCode;
  }
  throw new Error('Could not reserve a unique tipping invite code');
}

export async function rotateTippingInviteCode(
  input: { userId: string; compId: string },
  client: CompClient = prisma
): Promise<CompCommandResult<{ inviteCode: string }>> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      return await client.$transaction(async (tx) => {
        const comp = await tx.tippingComp.findUnique({ where: { id: input.compId } });
        if (!comp) return fail('not-found', 'Comp not found.');
        if (comp.ownerId !== input.userId)
          return fail('not-owner', 'Only the comp owner can change the code.');
        const inviteCode = await pickUnusedInviteCode(tx);
        await tx.tippingComp.update({ where: { id: comp.id }, data: { inviteCode } });
        return { ok: true as const, data: { inviteCode } };
      });
    } catch (error) {
      if (!isPrismaUniqueViolation(error)) throw error;
    }
  }
  throw new Error('Could not reserve a unique tipping invite code');
}

/** Removes a member and rotates the code, so the removed tipster cannot rejoin with the old one. */
export async function removeTippingMember(
  input: { userId: string; compId: string; memberUserId: string },
  client: CompClient = prisma
): Promise<CompCommandResult<{ inviteCode: string }>> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      return await client.$transaction(async (tx) => {
        // Same lock as renew, leave and account deletion, so they never interleave, and taken before the
        // owner is read, who may have just changed. A removal after a renew does not touch the renewal;
        // the owner removes the tipster there too.
        await lockComp(tx, input.compId);
        const comp = await tx.tippingComp.findUnique({ where: { id: input.compId } });
        if (!comp) return fail('not-found', 'Comp not found.');
        if (comp.ownerId !== input.userId)
          return fail('not-owner', 'Only the comp owner can remove tipsters.');
        if (input.memberUserId === comp.ownerId) {
          return fail('owner-cannot-leave', 'The owner stays in the comp they run.');
        }
        const removed = await tx.tippingCompMember.deleteMany({
          where: { compId: comp.id, userId: input.memberUserId },
        });
        if (removed.count === 0) return fail('not-member', 'That tipster is not in this comp.');
        const inviteCode = await pickUnusedInviteCode(tx);
        await tx.tippingComp.update({ where: { id: comp.id }, data: { inviteCode } });
        return { ok: true as const, data: { inviteCode } };
      });
    } catch (error) {
      if (!isPrismaUniqueViolation(error)) throw error;
    }
  }
  throw new Error('Could not reserve a unique tipping invite code');
}

/** Leaves a comp. The owner leaves only as its last member, which deletes the comp. */
export async function leaveTippingComp(
  input: { userId: string; compId: string },
  client: CompClient = prisma
): Promise<CompCommandResult<{ deletedComp: boolean }>> {
  return client.$transaction(async (tx) => {
    // Lock the comp row so a concurrent join cannot land between the count and delete, and so a leave
    // never interleaves with a renew or an account deletion. It comes before the owner is read: a
    // deleted owner may have just passed the comp to this tipster. Leaving after a renew does not
    // touch the renewal.
    await lockComp(tx, input.compId);
    const comp = await tx.tippingComp.findUnique({ where: { id: input.compId } });
    if (!comp) return fail('not-found', 'Comp not found.');
    const membership = await tx.tippingCompMember.findUnique({
      where: { compId_userId: { compId: comp.id, userId: input.userId } },
    });
    if (!membership) return fail('not-member', 'You are not in this comp.');
    if (comp.ownerId === input.userId) {
      const others = await tx.tippingCompMember.count({
        where: { compId: comp.id, userId: { not: input.userId } },
      });
      if (others > 0) {
        return fail(
          'owner-cannot-leave',
          'Remove the other tipsters before you leave a comp you run.'
        );
      }
      await tx.tippingComp.delete({ where: { id: comp.id } });
      return { ok: true as const, data: { deletedComp: true } };
    }
    await tx.tippingCompMember.delete({ where: { id: membership.id } });
    return { ok: true as const, data: { deletedComp: false } };
  });
}

type RenewResult = CompCommandResult<{
  id: string;
  inviteCode: string;
  season: number;
  /** False when the comp was already renewed and the caller is in that renewal. */
  created: boolean;
}>;

function existingRenewal(renewal: {
  id: string;
  inviteCode: string;
  season: number;
  members: unknown[];
}): RenewResult {
  // Only a member may be pointed at the renewal; it can have passed to another owner since.
  if (renewal.members.length === 0) {
    return fail('already-renewed', `This comp already continues in ${renewal.season}.`);
  }
  return {
    ok: true,
    data: {
      id: renewal.id,
      inviteCode: renewal.inviteCode,
      season: renewal.season,
      created: false,
    },
  };
}

/**
 * Starts the comp again for the next season: a new comp with the same name (or `name`), rules and
 * owner, a new invite code, and everyone currently in it carried over with their join order. The
 * old comp stays as that season's history. A comp renews once; asking again returns the renewal.
 */
export async function renewTippingComp(
  input: {
    userId: string;
    compId: string;
    name?: unknown;
    now?: Date;
    /** Defaults to the season new comps go on; tests pin it. */
    season?: number;
  },
  client: CompClient = prisma
): Promise<RenewResult> {
  const name = input.name === undefined || input.name === null ? null : cleanName(input.name, 60);
  if (input.name !== undefined && input.name !== null && !name) {
    return fail('invalid-input', 'Give the comp a name of up to 60 characters.');
  }
  const target = input.season ?? (await compSeason(input.now ?? new Date(), client));
  const renewalSelect = {
    id: true,
    inviteCode: true,
    season: true,
    members: { where: { userId: input.userId }, select: { id: true } },
  } as const;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      return await client.$transaction(async (tx): Promise<RenewResult> => {
        // The comp row lock orders this against joins, removals and leaves, and a second renew.
        if (!(await lockComp(tx, input.compId))) return fail('not-found', 'Comp not found.');
        const comp = await tx.tippingComp.findUniqueOrThrow({
          where: { id: input.compId },
          include: {
            renewal: { select: renewalSelect },
            members: {
              select: { userId: true, displayName: true, joinedAt: true, ownTips: true },
              orderBy: [{ joinedAt: 'asc' }, { userId: 'asc' }],
            },
          },
        });
        if (comp.ownerId !== input.userId) {
          return fail('not-owner', 'Only the comp owner can renew it.');
        }
        if (comp.renewal) return existingRenewal(comp.renewal);
        if (target <= comp.season) {
          return fail(
            'season-not-over',
            `${comp.season} is still the season tipping is on. Renew once ${comp.season + 1} is next.`
          );
        }
        await lockOwner(tx, input.userId);
        if ((await countOwnedInSeason(tx, input.userId, target)) >= MAX_COMPS_OWNED) {
          return tooManyComps(target);
        }
        const created = await tx.tippingComp.create({
          data: {
            name: name ?? comp.name,
            inviteCode: generateTippingInviteCode(),
            ownerId: input.userId,
            season: target,
            missedTip: comp.missedTip,
            perfectRoundBonus: comp.perfectRoundBonus,
            jokerEnabled: comp.jokerEnabled,
            renewedFromCompId: comp.id,
          },
        });
        // joinedAt carries over so the next owner on account deletion is the same in both seasons.
        await tx.tippingCompMember.createMany({
          data: comp.members.map((member) => ({
            compId: created.id,
            userId: member.userId,
            displayName: member.displayName,
            joinedAt: member.joinedAt,
            ownTips: member.ownTips,
          })),
        });
        return {
          ok: true,
          data: {
            id: created.id,
            inviteCode: created.inviteCode,
            season: created.season,
            created: true,
          },
        };
      });
    } catch (error) {
      if (!isPrismaUniqueViolation(error)) throw error;
      // A unique violation aborts the transaction. Either another renew won (answer with it) or the
      // invite code clashed (try again with a new one).
      const renewal = await client.tippingComp.findUnique({
        where: { renewedFromCompId: input.compId },
        select: renewalSelect,
      });
      if (renewal) return existingRenewal(renewal);
    }
  }
  throw new Error('Could not reserve a unique tipping invite code');
}
