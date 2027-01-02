import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { prisma } from '@/lib/prisma';
import { loadLeagueStandingsHistory } from '@/server/leagues/standingsHistoryLoader';

import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';

const LEAGUE = 'int-open-spots-league';
const SETTINGS = 'int-open-spots-settings';
const OWNER = 'int-open-spots-owner';
const SEASON = 'int-open-spots-season';

const removeFixture = () =>
  deleteLeagueFixtures(prisma, {
    leagueIds: [LEAGUE],
    playerIds: [],
    settingsIds: [SETTINGS],
    userIds: [OWNER],
  });

const loadSpots = async () => (await loadLeagueStandingsHistory(LEAGUE))?.openSpots;

describe('open spots on the ladder', () => {
  beforeEach(async () => {
    await removeFixture();
    await prisma.user.create({
      data: { id: OWNER, email: `${OWNER}@statly.local`, passwordHash: 'x', displayName: OWNER },
    });
    await prisma.leagueSettings.create({
      data: {
        id: SETTINGS,
        rosterSize: 1,
        benchSize: 0,
        maxTeams: 4,
        pickSeconds: 120,
        draftType: 'SNAKE',
        pickOrder: 'MANUAL',
        waiverRule: 'ROLLING',
        timeZone: 'Australia/Melbourne',
        locked: false,
      },
    });
    await prisma.league.create({
      data: {
        id: LEAGUE,
        name: 'Open spots',
        inviteCode: 'INTOPSP',
        ownerId: OWNER,
        settingsId: SETTINGS,
      },
    });
    await prisma.leagueSeason.create({
      data: { id: SEASON, leagueId: LEAGUE, label: '2027 season', year: 2027 },
    });
    await prisma.league.update({ where: { id: LEAGUE }, data: { activeSeasonId: SEASON } });
    await prisma.leagueMember.create({
      data: { leagueId: LEAGUE, userId: OWNER, role: 'OWNER', teamName: 'Owner' },
    });
    await prisma.leagueMigrationSlot.create({
      data: { leagueId: LEAGUE, teamName: 'Imported team' },
    });
  });
  afterAll(removeFixture);

  it('fills the ladder up to the league size, and follows a change to it', async () => {
    expect(await loadSpots()).toEqual([
      { teamName: 'Imported team' },
      { teamName: null },
      { teamName: null },
    ]);

    await prisma.leagueSettings.update({ where: { id: SETTINGS }, data: { maxTeams: 6 } });
    expect(await loadSpots()).toHaveLength(5);
  });

  it('shows none once the draft has started, when no team can join', async () => {
    await prisma.draft.create({
      data: { leagueId: LEAGUE, seasonId: SEASON, status: 'LIVE', totalPicks: 1 },
    });
    expect(await loadSpots()).toEqual([]);
  });
});
