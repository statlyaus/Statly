/**
 * A league can publish its competition before it drafts (publication does not check rosters). If it
 * never drafts, no team has a player, so none of its matchups can ever be scored. The hourly scoring
 * job must report that league as skipped, not as a stalled round, or the run fails every hour after
 * the first round's grace period and the cron monitor stops meaning anything for the other leagues.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

vi.mock('@/server/etl/etlRoundData', () => ({
  getRoundMatches: vi.fn().mockResolvedValue([]),
  getRoundMatchesResult: vi.fn().mockResolvedValue({ ok: true, matches: [] }),
  getRoundPlayerStatsResult: vi.fn().mockResolvedValue({ ok: true, stats: [] }),
}));

import { prisma } from '@/lib/prisma';
import {
  scoreStartedLeagueRounds,
  STALLED_ROUND_GRACE_HOURS,
} from '@/server/leagues/roundScoringSchedule';

import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';

const LEAGUE = 'int-undrafted-league';
const SETTINGS = 'int-undrafted-settings';
const USERS = ['int-undrafted-u1', 'int-undrafted-u2'];
const MEMBERS = ['int-undrafted-m1', 'int-undrafted-m2'];
const SEASON = 'int-undrafted-2026';

const ROUND_START = new Date('2026-03-26T08:30:00.000Z');
// Well past the grace period, so an unscored round would be reported as stalled.
const NOW = new Date(ROUND_START.getTime() + (STALLED_ROUND_GRACE_HOURS + 24) * 60 * 60 * 1000);

const removeFixture = () =>
  deleteLeagueFixtures(prisma, {
    leagueIds: [LEAGUE],
    playerIds: [],
    settingsIds: [SETTINGS],
    userIds: USERS,
  });

/** A published two-team league whose first round has started; nobody has drafted a player. */
async function seedPublishedUndraftedLeague() {
  await removeFixture();
  for (const id of USERS) {
    await prisma.user.create({
      data: { id, email: `${id}@statly.local`, passwordHash: 'x', displayName: id },
    });
  }
  await prisma.leagueSettings.create({
    data: {
      id: SETTINGS,
      rosterSize: 1,
      benchSize: 0,
      maxTeams: 2,
      pickSeconds: 120,
      draftType: 'SNAKE',
      pickOrder: 'MANUAL',
      waiverRule: 'ROLLING',
      timeZone: 'Australia/Melbourne',
      locked: false,
      competitionRulesVersion: 1,
      competitionStatus: 'PUBLISHED',
    },
  });
  await prisma.league.create({
    data: {
      id: LEAGUE,
      name: 'Never drafted',
      inviteCode: 'INTUNDR',
      ownerId: USERS[0]!,
      settingsId: SETTINGS,
    },
  });
  await prisma.leagueSeason.create({
    data: { id: SEASON, leagueId: LEAGUE, label: '2026 season', year: 2026 },
  });
  await prisma.league.update({ where: { id: LEAGUE }, data: { activeSeasonId: SEASON } });
  for (const [index, id] of MEMBERS.entries()) {
    await prisma.leagueMember.create({
      data: {
        id,
        leagueId: LEAGUE,
        userId: USERS[index]!,
        role: index === 0 ? 'OWNER' : 'MANAGER',
        teamName: id,
      },
    });
  }
  const competitionRound = await prisma.leagueCompetitionRound.create({
    data: {
      leagueId: LEAGUE,
      seasonId: SEASON,
      fixtureVersion: 1,
      round: 1,
      aflRound: 3,
      status: 'SCHEDULED',
      startsAt: ROUND_START,
      publishedAt: new Date('2026-02-01T00:00:00.000Z'),
    },
  });
  await prisma.leagueMatchup.create({
    data: {
      leagueId: LEAGUE,
      round: 1,
      fixtureVersion: 1,
      competitionRoundId: competitionRound.id,
      homeMemberId: MEMBERS[0]!,
      awayMemberId: MEMBERS[1]!,
      startsAt: ROUND_START,
    },
  });
}

describe('scheduled scoring of a published league that never drafted', () => {
  beforeEach(seedPublishedUndraftedLeague);
  afterAll(removeFixture);

  it('skips the league with a reason instead of failing the run with a stalled round', async () => {
    const run = await scoreStartedLeagueRounds(NOW);

    expect(run.stalledRounds.filter((round) => round.leagueId === LEAGUE)).toEqual([]);
    expect(run.failedLeagueIds).not.toContain(LEAGUE);
    expect(run.skippedLeagues).toContainEqual({ leagueId: LEAGUE, reason: 'no-rostered-players' });
    expect(run.leagues.find((league) => league.leagueId === LEAGUE)).toBeUndefined();
  });
});
