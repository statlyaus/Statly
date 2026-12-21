/**
 * Once-per-season Joker round commands: a tipster may activate their Joker on any round whose
 * first match has not yet started, and move or clear it until that first match bounces.
 */
import type { PrismaClient } from '@prisma/client';

import { buildExternalUserEmail } from '@/lib/externalUserEmail';
import { prisma } from '@/lib/prisma';

import { loadSeasonFixture } from './fixture';

export type JokerCommandCode = 'invalid-input' | 'round-locked' | 'joker-locked';

export type JokerCommandResult<T> =
  { ok: true; data: T } | { ok: false; code: JokerCommandCode; message: string };

type JokerClient = Pick<PrismaClient, '$transaction' | 'aflMatch' | 'tippingJokerRound'>;

function roundFirstStart(
  fixture: readonly { round: number; startTimeUtc: Date }[],
  round: number
): Date | null {
  let earliest: Date | null = null;
  for (const match of fixture) {
    if (match.round !== round) continue;
    if (!earliest || match.startTimeUtc.getTime() < earliest.getTime()) {
      earliest = match.startTimeUtc;
    }
  }
  return earliest;
}

export async function setJokerRound(
  input: { userId: string; season: number; round: number; now?: Date },
  client: JokerClient = prisma
): Promise<JokerCommandResult<{ season: number; round: number }>> {
  const now = input.now ?? new Date();
  const [fixture, existing] = await Promise.all([
    loadSeasonFixture(input.season, client),
    client.tippingJokerRound.findUnique({
      where: { userId_season: { userId: input.userId, season: input.season } },
      select: { round: true },
    }),
  ]);

  const targetStart = roundFirstStart(fixture, input.round);
  if (!targetStart) {
    return { ok: false, code: 'invalid-input', message: 'Round not found in this season.' };
  }
  if (targetStart.getTime() <= now.getTime()) {
    return {
      ok: false,
      code: 'round-locked',
      message: 'Your Joker must be played before the round’s first bounce.',
    };
  }

  if (existing && existing.round !== input.round) {
    const existingStart = roundFirstStart(fixture, existing.round);
    if (!existingStart || existingStart.getTime() <= now.getTime()) {
      return {
        ok: false,
        code: 'joker-locked',
        message: `Your Joker was already played in ${existing.round === 0 ? 'Opening round' : `Round ${existing.round}`}.`,
      };
    }
  }

  await client.$transaction(async (tx) => {
    await tx.user.upsert({
      where: { id: input.userId },
      update: {},
      create: {
        id: input.userId,
        email: buildExternalUserEmail(input.userId),
        passwordHash: 'firebase-auth',
        displayName: 'Tipster',
        timeZone: 'Australia/Melbourne',
      },
    });
    await tx.tippingJokerRound.upsert({
      where: { userId_season: { userId: input.userId, season: input.season } },
      update: { round: input.round },
      create: { userId: input.userId, season: input.season, round: input.round },
    });
  });

  return { ok: true, data: { season: input.season, round: input.round } };
}

export async function clearJokerRound(
  input: { userId: string; season: number; now?: Date },
  client: JokerClient = prisma
): Promise<JokerCommandResult<{ season: number; cleared: boolean }>> {
  const now = input.now ?? new Date();
  const [fixture, existing] = await Promise.all([
    loadSeasonFixture(input.season, client),
    client.tippingJokerRound.findUnique({
      where: { userId_season: { userId: input.userId, season: input.season } },
      select: { round: true },
    }),
  ]);

  if (!existing) {
    return { ok: true, data: { season: input.season, cleared: false } };
  }

  const existingStart = roundFirstStart(fixture, existing.round);
  if (!existingStart || existingStart.getTime() <= now.getTime()) {
    return {
      ok: false,
      code: 'joker-locked',
      message: 'Your Joker cannot be removed after the round’s first match has started.',
    };
  }

  await client.tippingJokerRound.delete({
    where: { userId_season: { userId: input.userId, season: input.season } },
  });
  return { ok: true, data: { season: input.season, cleared: true } };
}
