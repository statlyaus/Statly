/**
 * Which drafts keep the paid draft worker running, against PostgreSQL. A draft missed here never
 * starts by itself; a draft counted for too long costs money until someone notices.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { prisma } from '@/lib/prisma';
import { findDraftsNeedingWorker } from '@/server/draft/draftWorkerSwitch';

import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';
import { activateLeagueSeason } from './helpers/leagueSeason';

const P = 'int-draft-worker-switch';
const LEAGUE = `${P}-league`;
const SETTINGS = `${P}-settings`;
const DRAFT = `${P}-draft`;
const USERS = ['a', 'b', 'c', 'd'].map((name) => `${P}-${name}`);
const NOW = new Date('2027-02-20T08:00:00.000Z');
const minutesFromNow = (minutes: number) => new Date(NOW.getTime() + minutes * 60 * 1000);

const removeFixture = () =>
  deleteLeagueFixtures(prisma, {
    leagueIds: [LEAGUE],
    playerIds: [],
    settingsIds: [SETTINGS],
    userIds: USERS,
  });

async function createDraft({
  status,
  startAt = null,
  pickDeadlineAt = null,
  teams = 4,
}: {
  status: 'SCHEDULED' | 'LIVE' | 'PAUSED' | 'COMPLETED';
  startAt?: Date | null;
  pickDeadlineAt?: Date | null;
  teams?: number;
}) {
  await prisma.user.createMany({
    data: USERS.map((id) => ({
      id,
      email: `${id}@statly.local`,
      passwordHash: 'x',
      displayName: id,
    })),
  });
  await prisma.leagueSettings.create({
    data: {
      id: SETTINGS,
      rosterSize: 2,
      benchSize: 0,
      maxTeams: 4,
      pickSeconds: 60,
      draftType: 'SNAKE',
      startAt,
      timeZone: 'Australia/Melbourne',
    },
  });
  await prisma.league.create({
    data: {
      id: LEAGUE,
      name: 'Switch',
      inviteCode: 'INTDWSWI',
      ownerId: USERS[0]!,
      settingsId: SETTINGS,
    },
  });
  const seasonId = await activateLeagueSeason(prisma, LEAGUE);
  await prisma.draft.create({
    data: { id: DRAFT, leagueId: LEAGUE, seasonId, status, totalPicks: 8, pickDeadlineAt },
  });
  for (const [index, userId] of USERS.slice(0, teams).entries()) {
    const member = await prisma.leagueMember.create({
      data: {
        id: `${userId}-member`,
        leagueId: LEAGUE,
        userId,
        role: index === 0 ? 'OWNER' : 'MANAGER',
        teamName: userId,
      },
    });
    await prisma.draftOrder.create({
      data: { draftId: DRAFT, memberId: member.id, slot: index + 1 },
    });
  }
}

const needsWorker = async () => (await findDraftsNeedingWorker(NOW)).includes(DRAFT);

beforeEach(removeFixture);
afterAll(async () => {
  await removeFixture();
  await prisma.$disconnect();
});

describe('findDraftsNeedingWorker', () => {
  it.each([
    [16, false],
    [15, true],
    [0, true],
    [-15, true],
    [-16, false],
  ])('a scheduled draft starting in %i minutes: %s', async (minutes, needed) => {
    await createDraft({ status: 'SCHEDULED', startAt: minutesFromNow(minutes) });
    expect(await needsWorker()).toBe(needed);
  });

  it('ignores a scheduled draft with no start time, or with fewer than four teams', async () => {
    await createDraft({ status: 'SCHEDULED' });
    expect(await needsWorker()).toBe(false);

    await removeFixture();
    await createDraft({ status: 'SCHEDULED', startAt: minutesFromNow(5), teams: 3 });
    expect(await needsWorker()).toBe(false);
  });

  it('counts a live draft only within its 15-minute lead window until an hour past deadline', async () => {
    await createDraft({ status: 'LIVE', pickDeadlineAt: minutesFromNow(1) });
    expect(await needsWorker()).toBe(true);

    for (const [minutes, needed] of [
      [16, false],
      [15, true],
      [-60, true],
      [-61, false],
    ] as const) {
      await prisma.draft.update({
        where: { id: DRAFT },
        data: { pickDeadlineAt: minutesFromNow(minutes) },
      });
      expect(await needsWorker()).toBe(needed);
    }
  });

  it.each(['PAUSED', 'COMPLETED'] as const)('ignores a %s draft', async (status) => {
    await createDraft({ status, startAt: minutesFromNow(-10), pickDeadlineAt: minutesFromNow(1) });
    expect(await needsWorker()).toBe(false);
  });
});
