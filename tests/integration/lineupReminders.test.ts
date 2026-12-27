/**
 * Lineup reminders against PostgreSQL: only a coach whose team needs a change is told, once per
 * stage, inside their own league and season, and never when they switched the reminders off.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const START = new Date('2093-04-03T08:30:00Z');
const afl = vi.hoisted(() => ({ matches: [] as object[] }));

vi.mock('@/server/etl/etlRoundData', () => ({
  getRoundPlayerStatsResult: () => Promise.resolve({ ok: true, stats: [] }),
  getRoundMatchesResult: () => Promise.resolve({ ok: true, matches: afl.matches }),
  getRoundMatches: () => Promise.resolve(afl.matches),
}));

import { prisma } from '@/lib/prisma';
import { FOOTYWIRE_INJURY_SOURCE } from '@/server/injuries/injuryListConstants';
import { sendDueLineupReminders } from '@/server/leagues/lineupReminders';

import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';
import { activateLeagueSeason } from './helpers/leagueSeason';

// Phone notifications go to Expo, which no test may reach.
vi.stubEnv('NOTIFICATION_UNSUBSCRIBE_SECRET', 'integration-test-secret-with-enough-length');
vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));

const ID = 'int-lineup-reminders';
const LEAGUE = `${ID}-league`;
const SETTINGS = `${ID}-settings`;
/** One coach each: ready to play, holding an injured player, the same but muted, and no lineup. */
const COACHES = ['ready', 'hurt', 'muted', 'unset'] as const;
const user = (name: string) => `${ID}-user-${name}`;
const member = (name: string) => `${ID}-member-${name}`;
const player = (name: string) => `${ID}-player-${name}`;
/** Fit players in every lineup's other spots; only one lineup may hold a player in real play. */
const FILLERS = ['DEF', 'FWD', 'RUC', 'UTIL'] as const;
const PLAYERS = [...COACHES, ...FILLERS];
const hoursBefore = (hours: number) => new Date(START.getTime() - hours * 60 * 60 * 1000);

let seasonId: string;

async function removeFixture() {
  await prisma.pushDevice.deleteMany({ where: { userId: { in: COACHES.map(user) } } });
  await prisma.notificationDelivery.deleteMany({ where: { userId: { in: COACHES.map(user) } } });
  await prisma.injuryListSnapshot.deleteMany({ where: { id: `${ID}-snapshot` } });
  await deleteLeagueFixtures(prisma, {
    leagueIds: [LEAGUE],
    playerIds: PLAYERS.map(player),
    settingsIds: [SETTINGS],
    userIds: COACHES.map(user),
  });
}

const injury = (name: string) => ({
  clubName: 'Carlton',
  sourceKey: `${ID}-${name}`,
  playerName: name,
  injuryRaw: 'Knee',
  returnRaw: '4 weeks',
  status: 'WEEKS' as const,
  matchStatus: 'MATCHED' as const,
  playerId: player(name),
});

const saveLineup = (name: (typeof COACHES)[number]) =>
  prisma.leagueLineup.create({
    data: {
      leagueId: LEAGUE,
      seasonId,
      memberId: member(name),
      round: 1,
      players: {
        create: [
          { playerId: player(name), slot: 'MID', slotIndex: 0 },
          ...FILLERS.map((slot) => ({ playerId: player(slot), slot, slotIndex: 0 })),
        ],
      },
    },
  });

async function createFixture() {
  await prisma.user.createMany({
    data: COACHES.map((name) => ({
      id: user(name),
      email: `${user(name)}@statly.local`,
      passwordHash: 'x',
      displayName: name,
    })),
  });
  await prisma.leagueSettings.create({
    data: {
      id: SETTINGS,
      rosterSize: 1,
      benchSize: 0,
      maxTeams: 4,
      pickSeconds: 60,
      draftType: 'SNAKE',
      timeZone: 'Australia/Melbourne',
      competitionRulesVersion: 1,
      competitionStatus: 'ACTIVE',
      competitionRulesJson: { lockPolicy: 'INDIVIDUAL_GAME_START' },
      lineupSlotsJson: { MID: 1, DEF: 1, FWD: 1, RUC: 1, UTIL: 1 },
    },
  });
  await prisma.league.create({
    data: {
      id: LEAGUE,
      name: 'Lineup League',
      inviteCode: 'INTLNREM',
      ownerId: user('ready'),
      settingsId: SETTINGS,
    },
  });
  seasonId = await activateLeagueSeason(prisma, LEAGUE, 2093);
  await prisma.player.createMany({
    data: PLAYERS.map((name) => ({
      id: player(name),
      name: `Player ${name}`,
      club: 'Carlton',
      position: 'MID',
    })),
  });
  for (const name of COACHES) {
    await prisma.leagueMember.create({
      data: {
        id: member(name),
        leagueId: LEAGUE,
        userId: user(name),
        role: 'MANAGER',
        teamName: name,
        status: 'ACTIVE',
        ...(name === 'muted' ? { notificationSettingsJson: { lineupReminder: false } } : {}),
      },
    });
    await prisma.leagueRosterPlayer.create({
      data: { leagueId: LEAGUE, memberId: member(name), playerId: player(name) },
    });
    await prisma.pushDevice.create({
      data: { userId: user(name), token: `ExponentPushToken[${user(name)}]`, platform: 'ios' },
    });
  }
  const round = await prisma.leagueCompetitionRound.create({
    data: {
      leagueId: LEAGUE,
      seasonId,
      fixtureVersion: 1,
      round: 1,
      aflRound: 3,
      status: 'SCHEDULED',
      startsAt: START,
    },
  });
  for (const [home, away] of [
    ['ready', 'hurt'],
    ['muted', 'unset'],
  ]) {
    await prisma.leagueMatchup.create({
      data: {
        leagueId: LEAGUE,
        round: 1,
        fixtureVersion: 1,
        competitionRoundId: round.id,
        homeMemberId: member(home),
        awayMemberId: member(away),
      },
    });
  }
  for (const name of ['ready', 'hurt', 'muted'] as const) await saveLineup(name);
  await prisma.injuryListSnapshot.create({
    data: {
      id: `${ID}-snapshot`,
      source: FOOTYWIRE_INJURY_SOURCE,
      sourceUrl: 'https://example.test/injuries',
      contentSha256: `${ID}-sha`,
      fetchedAt: hoursBefore(30),
      confirmedAt: START,
      entries: { create: ['hurt', 'muted'].map(injury) },
    },
  });
}

const told = (channel: 'EMAIL' | 'PUSH') =>
  prisma.notificationDelivery.findMany({
    where: { leagueId: LEAGUE, channel },
    orderBy: [{ createdAt: 'asc' }, { userId: 'asc' }],
    select: { userId: true, eventType: true, subject: true, textBody: true, path: true },
  });

beforeEach(async () => {
  afl.matches = [];
  await removeFixture();
});
afterAll(async () => {
  await removeFixture();
  await prisma.$disconnect();
});

describe('sendDueLineupReminders', () => {
  it('tells only the coaches whose team needs a change, once per stage', async () => {
    await createFixture();

    await sendDueLineupReminders(hoursBefore(25));
    expect(await told('EMAIL')).toEqual([]);

    await sendDueLineupReminders(hoursBefore(20));
    await sendDueLineupReminders(hoursBefore(19));

    const emails = await told('EMAIL');
    expect(emails.map((row) => [row.userId, row.subject])).toEqual([
      [user('hurt'), 'Fix your Round 1 team in Lineup League'],
      [user('unset'), 'Confirm your Round 1 team in Lineup League'],
    ]);
    const pushes = await told('PUSH');
    expect(pushes.map((row) => row.userId)).toEqual([user('hurt'), user('unset')]);
    expect(pushes[0]).toMatchObject({ eventType: 'LINEUP_REMINDER', path: '/team' });
    expect(pushes[0]?.textBody).toContain('Player hurt is out: Knee (4 weeks).');

    // Two hours out: the coach still holding the injured player hears once more.
    await sendDueLineupReminders(hoursBefore(1.5));
    expect((await told('PUSH')).map((row) => row.userId)).toEqual([
      user('hurt'),
      user('unset'),
      user('hurt'),
    ]);
  });

  it('warns about a late out before the player’s own game, and never about a game under way', async () => {
    await createFixture();
    const game = new Date(START.getTime() + 24 * 60 * 60 * 1000);
    afl.matches = [
      { home_team: 'Carlton', away_team: 'Geelong', start_time_utc: game.toISOString() },
    ];
    const beforeGame = (hours: number) => new Date(game.getTime() - hours * 60 * 60 * 1000);

    await sendDueLineupReminders(beforeGame(6));
    expect(await told('PUSH')).toEqual([]);
    await sendDueLineupReminders(beforeGame(3));
    await sendDueLineupReminders(beforeGame(2));
    await sendDueLineupReminders(beforeGame(-1));

    expect((await told('PUSH')).map((row) => row.userId)).toEqual([user('hurt')]);
  });

  it('names each player out before a game once, however their games are spread', async () => {
    await createFixture();
    await prisma.injuryListEntry.create({
      data: { ...injury('DEF'), snapshotId: `${ID}-snapshot`, clubName: 'Geelong' },
    });
    await prisma.player.update({ where: { id: player('DEF') }, data: { club: 'Geelong' } });
    const game = new Date(START.getTime() + 24 * 60 * 60 * 1000);
    const later = new Date(game.getTime() + 3 * 60 * 60 * 1000);
    afl.matches = [
      { home_team: 'Carlton', away_team: 'Essendon', start_time_utc: game.toISOString() },
      { home_team: 'Geelong', away_team: 'Sydney', start_time_utc: later.toISOString() },
    ];

    for (const hours of [3, 0.5, -1, -2.5]) {
      await sendDueLineupReminders(new Date(game.getTime() - hours * 60 * 60 * 1000));
    }

    const bodies = (await told('PUSH'))
      .filter((row) => row.userId === user('hurt'))
      .map((row) => row.textBody);
    expect(bodies).toHaveLength(2);
    expect(bodies.filter((body) => body?.includes('Player hurt is out'))).toHaveLength(1);
    expect(bodies.filter((body) => body?.includes('Player DEF is out'))).toHaveLength(1);
  });

  it('leaves out a round of an earlier fixture and a league between seasons', async () => {
    await createFixture();
    await prisma.leagueSettings.update({
      where: { id: SETTINGS },
      data: { competitionRulesVersion: 2 },
    });
    await sendDueLineupReminders(hoursBefore(20));
    await prisma.leagueSettings.update({
      where: { id: SETTINGS },
      data: { competitionRulesVersion: 1, competitionStatus: 'COMPLETE' },
    });
    await sendDueLineupReminders(hoursBefore(20));

    expect(await told('EMAIL')).toEqual([]);
    expect(await told('PUSH')).toEqual([]);
  });
});
