/**
 * Once tips are committed, saving them answers with what persisted. A read that fails after the
 * commit (the refusal reasons, or the refreshed round the route sends back) must not turn a saved
 * sheet into an error, or the tipster is told "Nothing changed" about tips that did land.
 */
import type { NextRequest } from 'next/server';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/serverAuth', () => ({
  getAuthenticatedUserId: vi.fn(async () => 'tipping-int-committed-user'),
}));
vi.mock('@/lib/rateLimit', () => ({
  rateLimitConfigs: { api: {} },
  withRateLimit: () => async () => ({ success: true }),
}));
vi.mock('@/server/tipping/readModels', () => ({
  loadTippingRound: vi.fn(async () => {
    throw new Error('read replica went away');
  }),
}));

import type { PrismaClient } from '@prisma/client';

import { PUT } from '@/app/api/tipping/rounds/[season]/[round]/route';
import { prisma } from '@/lib/prisma';
import { saveTips } from '@/server/tipping/tipCommands';

const SEASON = 1905;
const USER = 'tipping-int-committed-user';
const OPEN = `${SEASON}-R1-CAR-RIC`;
const STARTED = `${SEASON}-R1-GEE-HAW`;

const hoursFromNow = (hours: number) => new Date(Date.now() + hours * 3_600_000);

async function cleanup() {
  await prisma.tip.deleteMany({ where: { season: SEASON } });
  await prisma.aflMatch.deleteMany({ where: { season: SEASON } });
  await prisma.user.deleteMany({ where: { id: USER } });
}

async function seedRound() {
  await prisma.aflMatch.createMany({
    data: [
      {
        matchUid: STARTED,
        season: SEASON,
        roundNumber: 1,
        homeTeam: 'Geelong',
        awayTeam: 'Hawthorn',
        venue: 'Kardinia Park',
        startTimeUtc: hoursFromNow(-2),
        status: 'in_progress',
        confirmedByeTeamsJson: [],
      },
      {
        matchUid: OPEN,
        season: SEASON,
        roundNumber: 1,
        homeTeam: 'Carlton',
        awayTeam: 'Richmond',
        venue: 'M.C.G.',
        startTimeUtc: hoursFromNow(24),
        status: 'scheduled',
        confirmedByeTeamsJson: [],
      },
    ],
  });
}

const storedTips = () =>
  prisma.tip.findMany({ where: { userId: USER, season: SEASON }, select: { matchUid: true } });

describe('saving tips after the commit', () => {
  beforeEach(async () => {
    await cleanup();
    await seedRound();
  });
  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  it('answers with the saved tips when re-reading the round fails after the commit', async () => {
    const request = new Request(`http://localhost/api/tipping/rounds/${SEASON}/1`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tips: [{ matchUid: OPEN, pickedClub: 'Carlton', margin: null }] }),
    }) as unknown as NextRequest;

    const response = await PUT(request, {
      params: Promise.resolve({ season: String(SEASON), round: '1' }),
    });

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      success: boolean;
      data: { saved: { matchUid: string }[]; refused: unknown[]; round: unknown };
    };
    expect(body.success).toBe(true);
    expect(body.data.saved.map((tip) => tip.matchUid)).toEqual([OPEN]);
    expect(body.data.refused).toEqual([]);
    expect(body.data.round).toBeNull();
    expect(await storedTips()).toEqual([{ matchUid: OPEN }]);
  });

  it('works out refusal reasons before the commit, so no read after it can fail the save', async () => {
    let fixtureReads = 0;
    const client = {
      $transaction: prisma.$transaction.bind(prisma),
      tip: prisma.tip,
      aflMatch: {
        findMany: (args: Parameters<PrismaClient['aflMatch']['findMany']>[0]) => {
          fixtureReads += 1;
          if (fixtureReads > 1) throw new Error('connection reset after commit');
          return prisma.aflMatch.findMany(args);
        },
      },
    } as unknown as Pick<PrismaClient, '$transaction' | 'aflMatch' | 'tip'>;

    const result = await saveTips(
      {
        userId: USER,
        season: SEASON,
        round: 1,
        tips: [
          { matchUid: OPEN, pickedClub: 'Richmond', margin: null },
          { matchUid: STARTED, pickedClub: 'Geelong', margin: null },
        ],
      },
      client
    );

    expect(result).toEqual({
      ok: true,
      saved: [{ matchUid: OPEN, pickedClub: 'Richmond', margin: null }],
      refused: [{ matchUid: STARTED, reason: 'locked' }],
    });
    expect(await storedTips()).toEqual([{ matchUid: OPEN }]);
  });
});
