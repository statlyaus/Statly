import type { PrismaClient } from '@prisma/client';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { prisma } from '@/lib/prisma';
import { joinLeague } from '@/server/leagues/memberCommands';

import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';
import { activateLeagueSeason } from './helpers/leagueSeason';

const LEAGUE = 'integration-draft-after-join';
const SETTINGS = `${LEAGUE}-settings`;
const OWNER = `${LEAGUE}-owner`;
const JOINERS = ['a', 'b', 'c'].map((name) => `${LEAGUE}-${name}`);
const PLAYERS = Array.from({ length: 12 }, (_, index) => `${LEAGUE}-player-${index}`);
const DAY_MS = 86_400_000;

const removeFixture = () =>
  deleteLeagueFixtures(prisma, {
    leagueIds: [LEAGUE],
    playerIds: PLAYERS,
    settingsIds: [SETTINGS],
    userIds: [OWNER, ...JOINERS],
  });

/** A league with only its owner in it, as when the draft time is set before anyone is invited. */
async function seedLeague(startAt: Date | null) {
  await prisma.user.create({
    data: { id: OWNER, email: `${OWNER}@statly.local`, passwordHash: 'x', displayName: OWNER },
  });
  await prisma.player.createMany({
    data: PLAYERS.map((id) => ({ id, name: id, club: 'Test', position: 'MID', active: true })),
  });
  await prisma.leagueSettings.create({
    data: {
      id: SETTINGS,
      rosterSize: 2,
      benchSize: 0,
      maxTeams: 8,
      pickSeconds: 60,
      positionLimitsJson: { DEF: 0, MID: 2, RUC: 0, FWD: 0, BENCH: 0 },
      draftType: 'SNAKE',
      pickOrder: 'RANDOM',
      waiverRule: 'ROLLING',
      startAt,
      timeZone: 'Australia/Melbourne',
    },
  });
  await prisma.league.create({
    data: {
      id: LEAGUE,
      name: 'Draft after join',
      inviteCode: 'INTDRAFTJOIN',
      ownerId: OWNER,
      settingsId: SETTINGS,
    },
  });
  await activateLeagueSeason(prisma, LEAGUE);
  await prisma.leagueMember.create({
    data: {
      id: `${LEAGUE}-owner-member`,
      leagueId: LEAGUE,
      userId: OWNER,
      role: 'OWNER',
      teamName: 'Owner FC',
      draftSlot: 1,
      joinedAt: new Date(),
    },
  });
}

const join = (userId: string, client: Pick<PrismaClient, '$transaction'> = prisma) =>
  joinLeague({ leagueId: LEAGUE, userId, teamName: `Team ${userId}` }, client);
const drafts = () =>
  prisma.draft.findMany({
    where: { leagueId: LEAGUE },
    include: { orders: { orderBy: { slot: 'asc' }, include: { member: true } } },
  });

beforeEach(async () => {
  await removeFixture();
});
afterAll(removeFixture);

describe('joining a league whose draft time was set while it had one team', () => {
  it('makes one open draft with every team in it when two managers join at once', async () => {
    await seedLeague(new Date(Date.now() + DAY_MS));

    const results = await Promise.all([join(JOINERS[0]), join(JOINERS[1])]);

    expect(results.map((result) => result.ok)).toEqual([true, true]);
    const [draft, ...others] = await drafts();
    expect(others).toEqual([]);
    expect(draft).toMatchObject({ status: 'SCHEDULED', lobbyStatus: 'COUNTDOWN', totalPicks: 6 });
    expect(draft.orders.map((row) => row.slot)).toEqual([1, 2, 3]);
    expect(draft.orders.map((row) => row.member.userId).sort()).toEqual(
      [OWNER, JOINERS[0], JOINERS[1]].sort()
    );
  });

  it('keeps the order of the teams already in the draft when another joins', async () => {
    await seedLeague(new Date(Date.now() + DAY_MS));
    await join(JOINERS[0]);
    await join(JOINERS[1]);
    const before = (await drafts())[0].orders.map((row) => row.memberId);

    await join(JOINERS[2]);

    const [draft] = await drafts();
    const after = draft.orders.map((row) => row.memberId);
    expect(after).toHaveLength(4);
    expect(after.filter((id) => before.includes(id))).toEqual(before);
    expect(draft.totalPicks).toBe(8);
  });

  it.each([
    ['no draft time is set', null],
    // The worker would start it within seconds of the fourth team joining.
    ['the draft time has passed', new Date(Date.now() - 60_000)],
  ])('makes no draft while %s', async (_case, startAt) => {
    await seedLeague(startAt);

    expect((await join(JOINERS[0])).ok).toBe(true);

    expect(await drafts()).toEqual([]);
  });

  it('still joins when the draft cannot be made, and the next join makes it', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await seedLeague(new Date(Date.now() + DAY_MS));
    const $transaction = vi
      .fn()
      .mockImplementationOnce((work: never) => prisma.$transaction(work))
      .mockRejectedValue(new Error('league is busy'));

    const result = await join(JOINERS[0], { $transaction } as unknown as PrismaClient);

    expect(result.ok).toBe(true);
    expect(await drafts()).toEqual([]);
    await join(JOINERS[1]);
    expect((await drafts())[0].orders).toHaveLength(3);
  });
});
