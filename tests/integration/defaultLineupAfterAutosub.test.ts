/**
 * An autosub covers one round. The next round's default lineup starts from the team the coach picked,
 * not from the scored lineup with the emergency still on the field. Runs the real autosubs and default
 * lineups on PostgreSQL; only the AFL provider is stubbed.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/server/etl/etlRoundData', () => ({
  getRoundMatches: vi.fn().mockResolvedValue([]),
  getRoundMatchesResult: vi.fn().mockResolvedValue({ ok: true, matches: [] }),
  getRoundPlayerStatsResult: vi.fn().mockResolvedValue({ ok: true, stats: [] }),
}));

import { prisma } from '@/lib/prisma';
import { ensureDefaultLineups } from '@/server/leagues/defaultLineups';
import { resolveAndPersistLineupAutosubs } from '@/server/leagues/lineupAutosubService';
import { lineupBeforeAutosubs } from '@/server/leagues/lineupBeforeAutosubs';

import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';

const P = 'int-autosubcarry';
const LEAGUE = `${P}-league`;
const SEASON = `${P}-season`;
const MEMBER = `${P}-member`;
const USER = `${P}-user`;
/** What the coach picked: two starters, then two on the interchange in the order they come on. */
const PICKED = {
  'MID 0': 'starter',
  'MID 1': 'second',
  'INTERCHANGE 0': 'first-sub',
  'INTERCHANGE 1': 'last-sub',
};
const NAMES = Object.values(PICKED);
const playerId = (name: string) => `${P}-${name}`;

const removeFixture = () =>
  deleteLeagueFixtures(prisma, {
    leagueIds: [LEAGUE],
    playerIds: NAMES.map(playerId),
    settingsIds: [`${P}-settings`],
    userIds: [USER],
  });

async function seedLeague() {
  await prisma.user.create({
    data: { id: USER, email: `${USER}@statly.local`, passwordHash: 'x', displayName: USER },
  });
  await prisma.leagueSettings.create({
    data: {
      id: `${P}-settings`,
      rosterSize: 4,
      benchSize: 0,
      maxTeams: 4,
      pickSeconds: 120,
      draftType: 'SNAKE',
      pickOrder: 'MANUAL',
      waiverRule: 'ROLLING',
      timeZone: 'Australia/Melbourne',
      competitionRulesVersion: 1,
      competitionStatus: 'ACTIVE',
      competitionRulesJson: { interchangeSlots: 2 },
      lineupSlotsJson: { DEF: 0, MID: 2, RUC: 0, FWD: 0, UTIL: 0 },
      scoringMode: 'H2H_MOST_CATEGORIES',
    },
  });
  await prisma.league.create({
    data: {
      id: LEAGUE,
      name: 'Autosub carry',
      inviteCode: 'INTASUBC',
      ownerId: USER,
      settingsId: `${P}-settings`,
      categoriesJson: ['goals'],
    },
  });
  await prisma.leagueSeason.create({
    data: { id: SEASON, leagueId: LEAGUE, label: '2026 season', year: 2026 },
  });
  await prisma.league.update({ where: { id: LEAGUE }, data: { activeSeasonId: SEASON } });
  await prisma.leagueMember.create({
    data: { id: MEMBER, leagueId: LEAGUE, userId: USER, role: 'OWNER', teamName: MEMBER },
  });
  await prisma.player.createMany({
    data: NAMES.map((name) => ({ id: playerId(name), name, club: 'GWS', position: 'MID' })),
  });
  await prisma.leagueRosterPlayer.createMany({
    data: NAMES.map((name) => ({
      leagueId: LEAGUE,
      memberId: MEMBER,
      playerId: playerId(name),
      acquiredBy: 'DRAFT',
    })),
  });
  for (const round of [1, 2, 3]) {
    await prisma.leagueCompetitionRound.create({
      data: {
        id: `${P}-r${round}`,
        leagueId: LEAGUE,
        seasonId: SEASON,
        fixtureVersion: 1,
        round,
        aflRound: round,
      },
    });
  }
  await prisma.leagueLineup.create({
    data: {
      leagueId: LEAGUE,
      seasonId: SEASON,
      memberId: MEMBER,
      round: 1,
      players: {
        create: Object.entries(PICKED).map(([spot, name]) => {
          const [slot, index] = spot.split(' ') as ['MID' | 'INTERCHANGE', string];
          return { playerId: playerId(name), slot, slotIndex: Number(index) };
        }),
      },
    },
  });
}

const readLineup = (round: number) =>
  prisma.leagueLineup.findFirstOrThrow({
    where: { leagueId: LEAGUE, memberId: MEMBER, round },
    include: { players: { include: { player: true } }, autosubs: true },
  });

type LineupRows = Awaited<ReturnType<typeof readLineup>>['players'];
const bySpot = (players: LineupRows) =>
  Object.fromEntries(players.map((row) => [`${row.slot} ${row.slotIndex}`, row.player.name]));
const teamIn = async (round: number) => bySpot((await readLineup(round)).players);

/** One scoring run of a finished round in which the named players did not play. */
async function scoreWithout(round: number, absent: string[]) {
  const lineup = await readLineup(round);
  await resolveAndPersistLineupAutosubs({
    leagueId: LEAGUE,
    lineupId: lineup.id,
    players: lineup.players,
    nonPlayingReasonByPlayerId: new Map(
      absent.map((name) => [playerId(name), 'DID_NOT_PLAY' as const])
    ),
  });
}

const makeDefault = (round: number) =>
  ensureDefaultLineups({ leagueId: LEAGUE, round, memberIds: [MEMBER] });

describe('the default lineup after an autosub', () => {
  beforeEach(async () => {
    await removeFixture();
    await seedLeague();
  });
  afterAll(removeFixture);

  it('starts from the team the coach picked, round after round', async () => {
    await scoreWithout(1, ['starter', 'second']);
    const scored = await teamIn(1);
    expect(scored).toEqual({
      'MID 0': 'first-sub',
      'MID 1': 'last-sub',
      'INTERCHANGE 0': 'starter',
      'INTERCHANGE 1': 'second',
    });

    await expect(makeDefault(2)).resolves.toBe(1);
    expect(await teamIn(2)).toEqual(PICKED);

    // Round 2 was itself a default, and has an autosub of its own.
    await scoreWithout(2, ['second']);
    await expect(makeDefault(3)).resolves.toBe(1);
    expect(await teamIn(3)).toEqual(PICKED);

    expect(await teamIn(1)).toEqual(scored);
  });

  it('puts back two autosubs that used the same interchange spot', async () => {
    await scoreWithout(1, ['starter']);
    // A stat correction: the starter did play, so he now covers the other one from the same spot.
    await scoreWithout(1, ['second']);
    expect(await teamIn(1)).toEqual({
      'MID 0': 'first-sub',
      'MID 1': 'starter',
      'INTERCHANGE 0': 'second',
      'INTERCHANGE 1': 'last-sub',
    });

    expect(bySpot(lineupBeforeAutosubs(await readLineup(1)))).toEqual(PICKED);
  });
});
