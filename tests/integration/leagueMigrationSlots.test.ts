import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { prisma } from '@/lib/prisma';
import { createCanonicalLeague } from '@/server/leagues/createLeagueService';
import { updateLeagueSettings } from '@/server/leagues/leagueSettingsService';
import { getLeagueInvitePreview } from '@/server/leagues/invitePreview';
import {
  joinLeague,
  removeLeagueMember,
  removeLeagueMigrationSlot,
} from '@/server/leagues/memberCommands';
import { REAL_DATA_NINE_CATEGORY_PRESET } from '@/types/fantasyCategories';
import type { MigrationSlotInput } from '@/types/leagues';
import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';

vi.mock('server-only', () => ({}));

const INVITE_CODE = 'INTMIGR1';
const SLUR = [...'snttbg']
  .map((letter) => String.fromCharCode(((letter.charCodeAt(0) - 84) % 26) + 97))
  .join('');
const userIds = ['owner', 'alpha', 'bravo', 'charlie'].map(
  (name) => `integration-migration-${name}`
);
const [ownerId, alphaId, bravoId, charlieId] = userIds;

async function removeFixture(): Promise<void> {
  const leagues = await prisma.league.findMany({
    where: { ownerId: { in: userIds } },
    select: { id: true, settingsId: true },
  });
  await deleteLeagueFixtures(prisma, {
    leagueIds: leagues.map((league) => league.id),
    playerIds: [],
    settingsIds: leagues.map((league) => league.settingsId),
    userIds,
  });
}

async function createMovedLeague(
  migrationSlots: MigrationSlotInput[],
  maxTeams = 4
): Promise<string> {
  const { league } = await createCanonicalLeague(
    {
      userId: ownerId,
      input: {
        name: 'Moved League',
        type: 'private',
        maxTeams,
        categories: [...REAL_DATA_NINE_CATEGORY_PRESET],
        ownerTeamName: 'Commissioner FC',
        migrationSlots,
      },
    },
    { generateInviteCode: () => INVITE_CODE }
  );
  return league.id;
}

async function slotIdFor(leagueId: string, teamName: string): Promise<string> {
  const slot = await prisma.leagueMigrationSlot.findFirstOrThrow({ where: { leagueId, teamName } });
  return slot.id;
}

describe('moving a league: imported teams on PostgreSQL', () => {
  beforeEach(removeFixture);
  afterAll(async () => {
    await removeFixture();
    await prisma.$disconnect();
  });

  it('gives a team to one person when two claim it at once', async () => {
    const leagueId = await createMovedLeague([
      { teamName: 'Bontempelli FC', placeholderCoach: 'Bazza', prevFinishRank: 1 },
      { teamName: 'Spoon Collectors' },
    ]);
    const migrationSlotId = await slotIdFor(leagueId, 'Bontempelli FC');

    const results = await Promise.all(
      [alphaId, bravoId].map((userId) => joinLeague({ leagueId, userId, migrationSlotId }))
    );

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.find((result) => !result.ok)).toMatchObject({ code: 'slot-already-claimed' });
    expect(await prisma.leagueMember.count({ where: { leagueId } })).toBe(2);

    const preview = await getLeagueInvitePreview(INVITE_CODE);
    expect(preview?.slots.map(({ teamName, status }) => ({ teamName, status }))).toEqual([
      { teamName: 'Bontempelli FC', status: 'CLAIMED' },
      { teamName: 'Spoon Collectors', status: 'UNCLAIMED' },
    ]);
  });

  it('keeps a spot for every imported team until the commissioner removes it', async () => {
    const leagueId = await createMovedLeague([
      { teamName: 'Team One' },
      { teamName: 'Team Two' },
      { teamName: 'Team Three' },
    ]);
    expect((await getLeagueInvitePreview(INVITE_CODE))?.openSpots).toBe(0);

    expect(await joinLeague({ leagueId, userId: alphaId, teamName: 'Gatecrashers' })).toMatchObject(
      {
        ok: false,
        code: 'slot-selection-required',
      }
    );

    const removed = await removeLeagueMigrationSlot({
      leagueId,
      actorUserId: ownerId,
      slotId: await slotIdFor(leagueId, 'Team Three'),
    });
    expect(removed.ok).toBe(true);
    expect((await joinLeague({ leagueId, userId: alphaId, teamName: 'Gatecrashers' })).ok).toBe(
      true
    );
  });

  it('opens a team again when the manager who claimed it is removed', async () => {
    const leagueId = await createMovedLeague([{ teamName: 'Team One' }]);
    const migrationSlotId = await slotIdFor(leagueId, 'Team One');
    expect((await joinLeague({ leagueId, userId: alphaId, migrationSlotId })).ok).toBe(true);

    await removeLeagueMember({ leagueId, actorUserId: ownerId, targetUserId: alphaId });

    expect(await joinLeague({ leagueId, userId: charlieId, migrationSlotId })).toMatchObject({
      ok: true,
      data: { member: { teamName: 'Team One' } },
    });
  });

  it('will not shrink the league below the teams it is holding spots for', async () => {
    const leagueId = await createMovedLeague(
      ['One', 'Two', 'Three', 'Four'].map((name) => ({ teamName: `Team ${name}` })),
      8
    );
    const shrinkTo = (maxTeams: number) =>
      updateLeagueSettings({ leagueId, actorMemberId: null, body: { maxTeams } });

    expect(await shrinkTo(4)).toMatchObject({
      ok: false,
      status: 409,
      body: { error: expect.stringContaining('room for 5 teams') },
    });
    expect(await shrinkTo(6)).toMatchObject({ ok: true });
  });

  it('accepts a short name written in emoji, or refuses it with a reason', async () => {
    // Two goats are four UTF-16 units and two characters, and PostgreSQL counts characters.
    await expect(createMovedLeague([{ teamName: '🐐🐐' }])).rejects.toMatchObject({ status: 400 });
    await expect(createMovedLeague([{ teamName: '🐐🐐🐐' }])).resolves.toEqual(expect.any(String));
  });

  it('refuses an imported team or coach name with a word Statly does not allow', async () => {
    const refusal = {
      status: 400,
      message: expect.stringContaining('has a word Statly does not allow'),
    };
    await expect(createMovedLeague([{ teamName: `The ${SLUR}s` }])).rejects.toMatchObject(refusal);
    await expect(
      createMovedLeague([{ teamName: 'Team One', placeholderCoach: SLUR }])
    ).rejects.toMatchObject(refusal);
  });
});
