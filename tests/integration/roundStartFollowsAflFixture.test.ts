/**
 * A competition round's start time is read from the AFL fixture at publication. When the AFL later
 * moves the round's first game, the hourly scoring job moves the round's start with it while the
 * round has not started, so player move locks and the Thursday lock follow the real first bounce.
 * A round that has started, or whose lineups have already locked, keeps its start time.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { prisma } from '@/lib/prisma';
import { findPlayersLockedForMove } from '@/server/leagues/playerMoveLock';
import { scoreStartedLeagueRounds } from '@/server/leagues/roundScoringSchedule';

import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';

const LEAGUE = 'int-round-follow-league';
const SETTINGS = 'int-round-follow-settings';
const OWNER = 'int-round-follow-owner';
const MEMBER = 'int-round-follow-member';
const SEASON = 'int-round-follow-2093';
const PLAYER = 'int-round-follow-tiger';

const AFL_SEASON = 2093;
const AFL_ROUND = 4;
const MOVED_GAME = 'int-round-follow-2093-R4-RIC-CAR';
const OTHER_GAME = 'int-round-follow-2093-R4-GEE-HAW';

// Thursday 2 April 2093, 7:30 pm in Melbourne (AEDT).
const THURSDAY_NIGHT = new Date('2093-04-02T08:30:00.000Z');
// Friday 3 April 2093, 7:40 pm: the first bounce when the competition was published.
const FRIDAY_NIGHT = new Date('2093-04-03T08:40:00.000Z');
const SATURDAY = new Date('2093-04-04T02:45:00.000Z');

const removeFixture = async () => {
  await deleteLeagueFixtures(prisma, {
    leagueIds: [LEAGUE],
    playerIds: [PLAYER],
    settingsIds: [SETTINGS],
    userIds: [OWNER],
  });
  await prisma.aflMatch.deleteMany({ where: { matchUid: { in: [MOVED_GAME, OTHER_GAME] } } });
};

async function seed({
  publishedStartsAt,
  movedGameStartsAt,
  status = 'SCHEDULED',
  lockPolicy = 'INDIVIDUAL_GAME_START',
}: {
  publishedStartsAt: Date;
  movedGameStartsAt: Date;
  status?: 'SCHEDULED' | 'LOCKED' | 'FINAL';
  lockPolicy?: 'INDIVIDUAL_GAME_START' | 'THURSDAY_7PM_AEST';
}) {
  await removeFixture();
  await prisma.user.create({
    data: { id: OWNER, email: `${OWNER}@statly.local`, passwordHash: 'x', displayName: OWNER },
  });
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
      competitionStatus: 'PENDING',
      competitionRulesJson: { lockPolicy },
    },
  });
  await prisma.league.create({
    data: {
      id: LEAGUE,
      name: 'Round follows fixture',
      inviteCode: 'INTRFOL',
      ownerId: OWNER,
      settingsId: SETTINGS,
    },
  });
  await prisma.leagueSeason.create({
    data: { id: SEASON, leagueId: LEAGUE, label: '2093 season', year: AFL_SEASON },
  });
  await prisma.league.update({ where: { id: LEAGUE }, data: { activeSeasonId: SEASON } });
  await prisma.leagueMember.create({
    data: { id: MEMBER, leagueId: LEAGUE, userId: OWNER, role: 'OWNER', teamName: 'Owner' },
  });
  await prisma.player.create({
    data: { id: PLAYER, name: 'Tiger Player', club: 'Richmond', position: 'MID' },
  });
  // The scheduled job skips a league where no team has a rostered player.
  await prisma.leagueRosterPlayer.create({
    data: { leagueId: LEAGUE, memberId: MEMBER, playerId: PLAYER },
  });

  const competitionRound = await prisma.leagueCompetitionRound.create({
    data: {
      leagueId: LEAGUE,
      seasonId: SEASON,
      fixtureVersion: 1,
      round: 1,
      aflRound: AFL_ROUND,
      status,
      startsAt: publishedStartsAt,
      publishedAt: new Date('2093-02-01T00:00:00.000Z'),
    },
  });
  await prisma.leagueMatchup.create({
    data: {
      leagueId: LEAGUE,
      round: 1,
      fixtureVersion: 1,
      competitionRoundId: competitionRound.id,
      homeMemberId: MEMBER,
      startsAt: publishedStartsAt,
    },
  });

  await prisma.aflMatch.createMany({
    data: [
      {
        matchUid: MOVED_GAME,
        season: AFL_SEASON,
        roundNumber: AFL_ROUND,
        homeTeam: 'Richmond',
        awayTeam: 'Carlton',
        venue: 'M.C.G.',
        startTimeUtc: movedGameStartsAt,
        status: 'scheduled',
        confirmedByeTeamsJson: [],
      },
      {
        matchUid: OTHER_GAME,
        season: AFL_SEASON,
        roundNumber: AFL_ROUND,
        homeTeam: 'Geelong',
        awayTeam: 'Hawthorn',
        venue: 'GMHBA Stadium',
        startTimeUtc: SATURDAY,
        status: 'scheduled',
        confirmedByeTeamsJson: [],
      },
    ],
  });
}

const recalculate = vi.fn(({ round }: { round: number }) =>
  Promise.resolve({
    status: 'LIVE' as const,
    recalculated: round,
    roundStatus: { hasUnavailableStatus: false, matches: [] },
  })
);

function storedRound() {
  return prisma.leagueCompetitionRound.findUniqueOrThrow({
    where: { leagueId_fixtureVersion_round: { leagueId: LEAGUE, fixtureVersion: 1, round: 1 } },
    select: { status: true, startsAt: true, matchups: { select: { startsAt: true } } },
  });
}

describe('a published round whose first AFL game is moved', () => {
  beforeEach(() => {
    recalculate.mockClear();
  });
  afterAll(removeFixture);

  it('starts when the game moved earlier starts, so its players lock for moves', async () => {
    await seed({ publishedStartsAt: FRIDAY_NIGHT, movedGameStartsAt: THURSDAY_NIGHT });
    const duringMovedGame = new Date(THURSDAY_NIGHT.getTime() + 60 * 60 * 1000);

    await scoreStartedLeagueRounds(duringMovedGame, recalculate as never);

    await expect(storedRound()).resolves.toEqual({
      status: 'SCHEDULED',
      startsAt: THURSDAY_NIGHT,
      matchups: [{ startsAt: THURSDAY_NIGHT }],
    });
    expect(recalculate).toHaveBeenCalledWith({ leagueId: LEAGUE, round: 1, finalize: false });
    await expect(
      findPlayersLockedForMove({ leagueId: LEAGUE, playerIds: [PLAYER], now: duringMovedGame })
    ).resolves.toEqual({
      ok: true,
      lockedPlayers: [{ playerId: PLAYER, name: 'Tiger Player' }],
      earlierRounds: [],
      validUntil: null,
    });
  });

  it('starts later when the first game moves later before the round starts', async () => {
    await seed({ publishedStartsAt: THURSDAY_NIGHT, movedGameStartsAt: FRIDAY_NIGHT });

    await scoreStartedLeagueRounds(new Date('2093-03-30T00:00:00.000Z'), recalculate as never);

    await expect(storedRound()).resolves.toEqual({
      status: 'SCHEDULED',
      startsAt: FRIDAY_NIGHT,
      matchups: [{ startsAt: FRIDAY_NIGHT }],
    });
  });

  it('keeps its start time once the round has started', async () => {
    await seed({ publishedStartsAt: THURSDAY_NIGHT, movedGameStartsAt: FRIDAY_NIGHT });

    await scoreStartedLeagueRounds(
      new Date(THURSDAY_NIGHT.getTime() + 60 * 1000),
      recalculate as never
    );

    await expect(storedRound()).resolves.toMatchObject({ startsAt: THURSDAY_NIGHT });
  });

  it('keeps its start time when it is locked or final', async () => {
    for (const status of ['LOCKED', 'FINAL'] as const) {
      await seed({ publishedStartsAt: FRIDAY_NIGHT, movedGameStartsAt: THURSDAY_NIGHT, status });

      await scoreStartedLeagueRounds(new Date('2093-03-30T00:00:00.000Z'), recalculate as never);

      await expect(storedRound()).resolves.toMatchObject({ status, startsAt: FRIDAY_NIGHT });
    }
  });

  it('does not move later once its Thursday lineup lock has passed', async () => {
    // Both games move to the next Monday: a Monday round locks at its own start, which would
    // reopen lineups that locked on Thursday.
    const nextMonday = new Date('2093-04-06T09:00:00.000Z');
    await seed({
      publishedStartsAt: FRIDAY_NIGHT,
      movedGameStartsAt: nextMonday,
      lockPolicy: 'THURSDAY_7PM_AEST',
    });
    await prisma.aflMatch.update({
      where: { matchUid: OTHER_GAME },
      data: { startTimeUtc: nextMonday },
    });

    // Friday morning: past Thursday 7 pm, before the published Friday night start.
    await scoreStartedLeagueRounds(new Date('2093-04-03T00:00:00.000Z'), recalculate as never);

    await expect(storedRound()).resolves.toMatchObject({ startsAt: FRIDAY_NIGHT });
  });
});
