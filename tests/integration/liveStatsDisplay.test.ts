/**
 * In-play stats from the AFL (`AflLiveStats`) reach a league's matchup page and nothing else: scoring,
 * autosubs and stored results wait for Footywire, whose rows replace them. Every read is real.
 */
import type { AflMatchStatus, Prisma } from '@prisma/client';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { prisma } from '@/lib/prisma';
import {
  loadLeagueMatchupReadModel,
  recalculateLeagueRoundMatchups,
} from '@/server/leagues/matchupReadModel';

import { withRoundEtlDataCache } from '@/server/leagues/roundEtlDataCache';

import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';

const P = 'int-live-display';
const LEAGUE = `${P}-league`;
const SETTINGS = `${P}-settings`;
const [HOME, AWAY] = [`${P}-home`, `${P}-away`] as const;
const MEMBERS = [HOME, AWAY];
const userOf = (id: string) => `${id}-user`;
const playerOf = (id: string) => `${id}-player`;
// A season no other test uses: AFL rows are global.
const YEAR = 2093;
const MATCH = `${YEAR}-R1-SYD-GEE`;
const START = new Date('2093-03-17T08:30:00.000Z');
const at = (minutes: number) => new Date(START.getTime() + minutes * 60_000);

async function removeFixture() {
  await prisma.aflMatchResult.deleteMany({ where: { season: YEAR } });
  await prisma.aflMatch.deleteMany({ where: { season: YEAR } });
  await deleteLeagueFixtures(prisma, {
    leagueIds: [LEAGUE],
    playerIds: MEMBERS.map(playerOf),
    settingsIds: [SETTINGS],
    userIds: MEMBERS.map(userOf),
  });
}

/** A league with one matchup in AFL round 1: a Sydney player against a Geelong one. */
async function seed(leagueFormat: 'STANDARD' | 'NO_LOSERS' = 'STANDARD') {
  await removeFixture();
  await prisma.user.createMany({
    data: MEMBERS.map((id) => ({
      id: userOf(id),
      email: `${id}@statly.local`,
      passwordHash: 'x',
      displayName: id,
    })),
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
      competitionRulesVersion: 1,
      competitionStatus: 'PUBLISHED',
      scoringMode: 'H2H_MOST_CATEGORIES',
      leagueFormat,
    },
  });
  await prisma.league.create({
    data: {
      id: LEAGUE,
      name: 'Live stats',
      inviteCode: 'INTLIVE',
      ownerId: userOf(HOME),
      settingsId: SETTINGS,
      categoriesJson: ['goals'],
    },
  });
  const season = await prisma.leagueSeason.create({
    data: { leagueId: LEAGUE, label: 'Season', year: YEAR },
  });
  await prisma.league.update({ where: { id: LEAGUE }, data: { activeSeasonId: season.id } });
  await prisma.leagueMember.createMany({
    data: MEMBERS.map((id, index) => ({
      id,
      leagueId: LEAGUE,
      userId: userOf(id),
      role: 'MANAGER' as const,
      teamName: id,
      draftSlot: index + 1,
    })),
  });
  await prisma.player.createMany({
    data: MEMBERS.map((id) => ({
      id: playerOf(id),
      name: playerOf(id),
      club: id === HOME ? 'Sydney' : 'Geelong',
      position: 'MID',
    })),
  });
  await prisma.playerExternalIdentity.createMany({
    data: MEMBERS.flatMap((id) =>
      ['afl', 'footywire'].map((provider) => ({
        provider,
        externalId: `${provider}-${id}`,
        playerId: playerOf(id),
        verifiedAt: START,
      }))
    ),
  });
  const round = await prisma.leagueCompetitionRound.create({
    data: {
      leagueId: LEAGUE,
      seasonId: season.id,
      fixtureVersion: 1,
      round: 1,
      aflRound: 1,
      phase: 'REGULAR',
      status: 'SCHEDULED',
      startsAt: START,
    },
  });
  await prisma.leagueMatchup.create({
    data: {
      leagueId: LEAGUE,
      round: 1,
      fixtureVersion: 1,
      competitionRoundId: round.id,
      homeMemberId: HOME,
      awayMemberId: AWAY,
    },
  });
  for (const memberId of MEMBERS) {
    await prisma.leagueRosterPlayer.create({
      data: { leagueId: LEAGUE, memberId, playerId: playerOf(memberId) },
    });
    await prisma.leagueLineup.create({
      data: {
        leagueId: LEAGUE,
        seasonId: season.id,
        memberId,
        round: 1,
        players: { create: { playerId: playerOf(memberId), slot: 'MID', slotIndex: 0 } },
      },
    });
  }
  await prisma.aflMatch.create({
    data: {
      matchUid: MATCH,
      season: YEAR,
      roundNumber: 1,
      homeTeam: 'Sydney',
      awayTeam: 'Geelong',
      venue: 'S.C.G.',
      startTimeUtc: START,
      status: 'in_progress',
      confirmedByeTeamsJson: [],
    },
  });
}

const club = (id: string) =>
  id === HOME ? { team: 'Sydney', teamAbbr: 'SYD' } : { team: 'Geelong', teamAbbr: 'GEE' };

async function live(home: number, away: number, checkedAt = at(60)) {
  const goals = { [HOME]: home, [AWAY]: away };
  const playersJson = MEMBERS.map((id) => ({
    aflPlayerId: `afl-${id}`,
    name: id,
    ...club(id),
    stats: { goals: goals[id], minutes: null, tog_pct: 80 },
  })) as Prisma.InputJsonValue;
  await prisma.aflLiveStats.upsert({
    where: { matchUid: MATCH },
    create: { matchUid: MATCH, playersJson, checkedAt },
    update: { playersJson, checkedAt },
  });
}

async function footywire(home: number, away: number) {
  const goals = { [HOME]: home, [AWAY]: away };
  await prisma.playerMatchStat.createMany({
    data: MEMBERS.map((id) => ({
      matchUid: MATCH,
      footywirePlayerUid: `footywire-${id}`,
      season: YEAR,
      roundNumber: 1,
      ...club(id),
      opposition: 'x',
      oppositionAbbr: 'x',
      playerName: id,
      statsJson: { goals: goals[id], minutes: null, tog_pct: 80 },
      sourceChecksum: 'x',
      lastUpdatedAt: at(180),
    })),
  });
}

const setMatch = (status: AflMatchStatus) =>
  prisma.aflMatch.update({ where: { matchUid: MATCH }, data: { status } });

async function page() {
  const model = await loadLeagueMatchupReadModel({
    leagueId: LEAGUE,
    userId: userOf(HOME),
    round: 1,
    canManage: false,
  });
  const [card] = model!.matchups;
  const [row] = card.categoryRows;
  return {
    status: card.status,
    goals: [row.homeValue, row.awayValue],
    game: card.homeMember!.players[0].game?.state,
    liveStats: model!.liveStats,
    updated: model!.statsUpdatedAt,
    waiting: card.waitingOnResults,
    strip: model!.noLosersRound?.games.map(({ state }) => state),
  };
}

const score = () => recalculateLeagueRoundMatchups({ leagueId: LEAGUE, round: 1 });
const stored = () =>
  prisma.leagueMatchup.findFirstOrThrow({
    where: { leagueId: LEAGUE },
    select: { status: true, homeCategoryWins: true, scores: { select: { id: true } } },
  });

describe('live AFL stats on the matchup page', () => {
  beforeEach(() => seed());
  afterAll(removeFixture);

  it('shows each new reading while the game is still being played', async () => {
    await live(2, 1);
    expect(await page()).toMatchObject({
      status: 'LIVE',
      goals: [2, 1],
      game: 'IN_PROGRESS',
      liveStats: true,
      updated: at(60).toISOString(),
    });
    await live(2, 4, at(61));
    expect(await page()).toMatchObject({ goals: [2, 4], updated: at(61).toISOString() });
  });

  it('shows the game as being played before the fixture is refreshed', async () => {
    await setMatch('scheduled');
    await live(1, 0, at(1));
    expect(await page()).toMatchObject({ status: 'LIVE', goals: [1, 0], game: 'IN_PROGRESS' });
  });

  it('never scores a round from them, even once the match is over and a page has shown them', async () => {
    await live(2, 1);
    await setMatch('final');
    const result = await withRoundEtlDataCache(async () => {
      await page();
      return score();
    });

    expect(result).toMatchObject({ recalculated: 0 });
    expect(await stored()).toEqual({ status: 'SCHEDULED', homeCategoryWins: 0, scores: [] });
    expect(await page()).toMatchObject({ goals: [2, 1], liveStats: true });
  });

  it('gives way to the Footywire numbers, which score the round', async () => {
    await live(2, 1);
    await page();
    await setMatch('final');
    await footywire(3, 1);

    expect(await page()).toMatchObject({
      goals: [3, 1],
      liveStats: false,
      updated: at(180).toISOString(),
    });
    await score();
    expect(await stored()).toMatchObject({ status: 'FINAL', homeCategoryWins: 1 });
  });

  it('drops the numbers of a match that was abandoned or put back to a later start', async () => {
    await live(2, 1);
    await prisma.aflMatch.update({ where: { matchUid: MATCH }, data: { startTimeUtc: at(600) } });
    expect(await page()).toMatchObject({ liveStats: false, updated: null });

    await prisma.aflMatch.update({ where: { matchUid: MATCH }, data: { startTimeUtc: START } });
    expect(await page()).toMatchObject({ liveStats: true });
    await prisma.aflMatchResult.create({
      data: {
        matchUid: MATCH,
        season: YEAR,
        round: 1,
        homeClub: 'Sydney',
        awayClub: 'Geelong',
        matchId: `${P}-abandoned`,
        fetchedAt: START,
        contentHash: 'x',
        status: 'ABANDONED',
      },
    });
    expect(await page()).toMatchObject({ liveStats: false, updated: null });
  });

  it('is not waiting on a No Losers result while the game is still being played', async () => {
    await seed('NO_LOSERS');
    await live(2, 1);
    expect(await page()).toMatchObject({ goals: [2, 1], waiting: [], strip: ['IN_PROGRESS'] });

    await setMatch('final');
    expect((await page()).waiting).toEqual(['Waiting on the result of Sydney v Geelong']);
  });
});
