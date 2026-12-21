import { randomInt } from 'node:crypto';

import { Prisma, type PrismaClient, type TippingMissedTipRule } from '@prisma/client';

import { buildExternalUserEmail } from '@/lib/externalUserEmail';
import { prisma } from '@/lib/prisma';

import { currentTippingSeason, loadSeasonFixture } from './fixture';

const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const TIPPING_INVITE_CODE_LENGTH = 8;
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
  | 'not-member';

export type CompCommandResult<T> =
  { ok: true; data: T } | { ok: false; code: CompCommandCode; message: string };

type CompClient = Pick<
  PrismaClient,
  '$transaction' | 'tippingComp' | 'tippingCompMember' | 'aflMatch'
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

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

async function ensureUser(tx: Prisma.TransactionClient, userId: string, displayName: string) {
  await tx.user.upsert({
    where: { id: userId },
    update: {},
    create: {
      id: userId,
      email: buildExternalUserEmail(userId),
      passwordHash: 'firebase-auth',
      displayName,
      timeZone: 'Australia/Melbourne',
    },
  });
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

function parseRules(
  input: CompRulesInput
):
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
  const owned = await client.tippingComp.count({ where: { ownerId: input.userId } });
  if (owned >= MAX_COMPS_OWNED) {
    return fail('too-many-comps', `You can run up to ${MAX_COMPS_OWNED} comps.`);
  }
  const season = input.season ?? (await currentTippingSeason(now, client, 'next'));

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const inviteCode = generateTippingInviteCode();
    try {
      const comp = await client.$transaction(async (tx) => {
        await ensureUser(tx, input.userId, displayName);
        const created = await tx.tippingComp.create({
          data: {
            name,
            inviteCode,
            ownerId: input.userId,
            season,
            missedTip: rules.missedTip ?? 'AWAY',
            perfectRoundBonus: rules.perfectRoundBonus ?? 0,
            jokerEnabled: rules.jokerEnabled ?? false,
          },
        });
        await tx.tippingCompMember.create({
          data: { compId: created.id, userId: input.userId, displayName },
        });
        return created;
      });
      return { ok: true, data: { id: comp.id, inviteCode: comp.inviteCode, season: comp.season } };
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
  }
  throw new Error('Could not reserve a unique tipping invite code');
}

export async function joinTippingComp(
  input: { userId: string; code: unknown; displayName: unknown },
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
    if (existing) return fail('already-member', `You are already in ${comp.name}.`);
    const members = await tx.tippingCompMember.count({ where: { compId: comp.id } });
    if (members >= MAX_COMP_MEMBERS) {
      return fail(
        'comp-full',
        `${comp.name} has ${MAX_COMP_MEMBERS} tipsters, the most a comp holds.`
      );
    }
    await ensureUser(tx, input.userId, displayName);
    await tx.tippingCompMember.create({
      data: { compId: comp.id, userId: input.userId, displayName },
    });
    return { ok: true as const, data: { id: comp.id, name: comp.name } };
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

async function rotateCode(tx: Prisma.TransactionClient, compId: string): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const inviteCode = generateTippingInviteCode();
    const clash = await tx.tippingComp.findUnique({ where: { inviteCode }, select: { id: true } });
    if (clash) continue;
    try {
      await tx.tippingComp.update({ where: { id: compId }, data: { inviteCode } });
      return inviteCode;
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
  }
  throw new Error('Could not reserve a unique tipping invite code');
}

export async function rotateTippingInviteCode(
  input: { userId: string; compId: string },
  client: CompClient = prisma
): Promise<CompCommandResult<{ inviteCode: string }>> {
  return client.$transaction(async (tx) => {
    const comp = await tx.tippingComp.findUnique({ where: { id: input.compId } });
    if (!comp) return fail('not-found', 'Comp not found.');
    if (comp.ownerId !== input.userId)
      return fail('not-owner', 'Only the comp owner can change the code.');
    return { ok: true as const, data: { inviteCode: await rotateCode(tx, comp.id) } };
  });
}

/** Removes a member and rotates the code, so the removed tipster cannot rejoin with the old one. */
export async function removeTippingMember(
  input: { userId: string; compId: string; memberUserId: string },
  client: CompClient = prisma
): Promise<CompCommandResult<{ inviteCode: string }>> {
  return client.$transaction(async (tx) => {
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
    return { ok: true as const, data: { inviteCode: await rotateCode(tx, comp.id) } };
  });
}

/** Leaves a comp. The owner leaves only as its last member, which deletes the comp. */
export async function leaveTippingComp(
  input: { userId: string; compId: string },
  client: CompClient = prisma
): Promise<CompCommandResult<{ deletedComp: boolean }>> {
  return client.$transaction(async (tx) => {
    const comp = await tx.tippingComp.findUnique({ where: { id: input.compId } });
    if (!comp) return fail('not-found', 'Comp not found.');
    const membership = await tx.tippingCompMember.findUnique({
      where: { compId_userId: { compId: comp.id, userId: input.userId } },
    });
    if (!membership) return fail('not-member', 'You are not in this comp.');
    if (comp.ownerId === input.userId) {
      // Lock the comp row so a concurrent join cannot land between the count and delete.
      await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "TippingComp" WHERE "id" = ${comp.id} FOR UPDATE`;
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
