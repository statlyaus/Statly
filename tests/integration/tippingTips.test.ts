/**
 * Saving tips against the migrated PostgreSQL schema: a tip lands only while its match is still
 * scheduled and before its start by the database clock, a tip for a club not playing or a match in
 * another round is refused, and a margin is taken only on the round's margin match.
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { prisma } from '@/lib/prisma';
import { saveTips } from '@/server/tipping/tipCommands';

const SEASON = 1902;
const USER = 'tipping-int-user-1';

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
        matchUid: `${SEASON}-R1-GEE-HAW`,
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
        matchUid: `${SEASON}-R1-CAR-RIC`,
        season: SEASON,
        roundNumber: 1,
        homeTeam: 'Carlton',
        awayTeam: 'Richmond',
        venue: 'M.C.G.',
        startTimeUtc: hoursFromNow(24),
        status: 'scheduled',
        confirmedByeTeamsJson: [],
      },
      {
        matchUid: `${SEASON}-R1-SYD-COL`,
        season: SEASON,
        roundNumber: 1,
        homeTeam: 'Sydney',
        awayTeam: 'Collingwood',
        venue: 'S.C.G.',
        startTimeUtc: hoursFromNow(48),
        status: 'scheduled',
        confirmedByeTeamsJson: [],
      },
      {
        matchUid: `${SEASON}-R2-ESS-ADE`,
        season: SEASON,
        roundNumber: 2,
        homeTeam: 'Essendon',
        awayTeam: 'Adelaide',
        venue: 'Docklands',
        startTimeUtc: hoursFromNow(200),
        status: 'scheduled',
        confirmedByeTeamsJson: [],
      },
    ],
  });
}

describe('saveTips', () => {
  beforeEach(async () => {
    await cleanup();
    await seedRound();
  });
  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  it('saves open tips, refuses a started match, and reports both', async () => {
    const result = await saveTips({
      userId: USER,
      season: SEASON,
      round: 1,
      tips: [
        { matchUid: `${SEASON}-R1-GEE-HAW`, pickedClub: 'Geelong', margin: 12 },
        { matchUid: `${SEASON}-R1-CAR-RIC`, pickedClub: 'Richmond', margin: null },
      ],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.saved.map((tip) => tip.matchUid)).toEqual([`${SEASON}-R1-CAR-RIC`]);
    expect(result.refused).toEqual([{ matchUid: `${SEASON}-R1-GEE-HAW`, reason: 'locked' }]);
    const stored = await prisma.tip.findMany({ where: { userId: USER } });
    expect(stored.map((tip) => [tip.matchUid, tip.pickedClub, tip.round])).toEqual([
      [`${SEASON}-R1-CAR-RIC`, 'Richmond', 1],
    ]);
  });

  it('changes a tip before the bounce and keeps one row', async () => {
    const uid = `${SEASON}-R1-SYD-COL`;
    await saveTips({
      userId: USER,
      season: SEASON,
      round: 1,
      tips: [{ matchUid: uid, pickedClub: 'Sydney', margin: null }],
    });
    await saveTips({
      userId: USER,
      season: SEASON,
      round: 1,
      tips: [{ matchUid: uid, pickedClub: 'Collingwood', margin: null }],
    });
    const stored = await prisma.tip.findMany({ where: { userId: USER } });
    expect(stored).toHaveLength(1);
    expect(stored[0]?.pickedClub).toBe('Collingwood');
  });

  it('refuses a club that is not playing and a match from another round', async () => {
    const result = await saveTips({
      userId: USER,
      season: SEASON,
      round: 1,
      tips: [
        { matchUid: `${SEASON}-R1-SYD-COL`, pickedClub: 'Geelong', margin: null },
        { matchUid: `${SEASON}-R2-ESS-ADE`, pickedClub: 'Essendon', margin: null },
      ],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.saved).toEqual([]);
    expect(result.refused).toEqual([
      { matchUid: `${SEASON}-R1-SYD-COL`, reason: 'club-not-playing' },
      { matchUid: `${SEASON}-R2-ESS-ADE`, reason: 'not-in-round' },
    ]);
  });

  it('takes a margin only on the round’s margin match', async () => {
    // Geelong v Hawthorn starts first, so it is round 1's margin match even though it has started.
    const result = await saveTips({
      userId: USER,
      season: SEASON,
      round: 1,
      tips: [{ matchUid: `${SEASON}-R1-CAR-RIC`, pickedClub: 'Carlton', margin: 20 }],
    });
    expect(result).toMatchObject({ ok: false, code: 'margin-not-allowed' });
    expect(await prisma.tip.count({ where: { userId: USER } })).toBe(0);
  });

  it('rejects a margin outside 0 to 300 before writing anything', async () => {
    const result = await saveTips({
      userId: USER,
      season: SEASON,
      round: 2,
      tips: [{ matchUid: `${SEASON}-R2-ESS-ADE`, pickedClub: 'Essendon', margin: 301 }],
    });
    expect(result).toMatchObject({ ok: false, code: 'invalid-margin' });
  });
});
