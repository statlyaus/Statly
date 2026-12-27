import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const prismaMocks = vi.hoisted(() => ({
  league: { findUnique: vi.fn() },
  leagueSettings: { findFirst: vi.fn() },
  leagueCompetitionRound: { findMany: vi.fn() },
  player: { findMany: vi.fn() },
}));
const getRoundMatchesResult = vi.hoisted(() => vi.fn());

vi.mock('@/lib/prisma', () => ({ prisma: prismaMocks }));
vi.mock('@/server/etl/etlRoundData', () => ({ getRoundMatchesResult }));
vi.mock('@/server/players/playerIdentityService', () => ({
  resolveCanonicalPlayerIds: vi.fn(),
}));

import {
  describeLockedPlayers,
  findFirstOpenRound,
  findPlayersLockedForMove,
  findRoundInProgress,
} from '@/server/leagues/playerMoveLock';
import { hasMoveTimingExpired } from '@/server/leagues/moveTimingGuard';

const NOW = new Date('2026-07-18T06:00:00.000Z');
const round = (
  number: number,
  startsAt: string | null,
  endsAt: string | null,
  status: 'SCHEDULED' | 'NO_MATCHUP' | 'PENDING' | 'LOCKED' | 'FINAL' = 'SCHEDULED'
) => ({
  round: number,
  aflRound: number,
  status,
  startsAt: startsAt ? new Date(startsAt) : null,
  endsAt: endsAt ? new Date(endsAt) : null,
  season: { year: 2026 },
});

const roundOne = round(1, '2026-07-09T09:00:00.000Z', '2026-07-12T09:00:00.000Z', 'FINAL');
const roundTwo = round(2, '2026-07-16T09:00:00.000Z', '2026-07-19T09:00:00.000Z');
const roundThree = round(3, '2026-07-23T09:00:00.000Z', '2026-07-26T09:00:00.000Z');

function match(home: string, away: string, start: string) {
  return { home_team: home, away_team: away, start_time_utc: start };
}

describe('round in progress', () => {
  it('is the started round that has not ended or been finalized', () => {
    expect(findRoundInProgress([roundOne, roundTwo, roundThree], NOW)?.round).toBe(2);
    expect(findRoundInProgress([roundOne, roundThree], NOW)).toBeNull();
    expect(
      findRoundInProgress([{ ...roundTwo, status: 'NO_MATCHUP' as const }, roundThree], NOW)
    ).toBeNull();
  });

  it('opens lineups from the round in progress, else the next round to start', () => {
    expect(findFirstOpenRound([roundOne, roundTwo, roundThree], NOW)).toBe(2);
    expect(findFirstOpenRound([roundOne, roundThree], NOW)).toBe(3);
    expect(findFirstOpenRound([roundOne], NOW)).toBeNull();
  });

  it('never goes back to an older round a postponed match has kept open', () => {
    const openRoundOne = { ...roundOne, status: 'LOCKED' as const, endsAt: null };
    const finalRoundTwo = { ...roundTwo, status: 'FINAL' as const };
    expect(findRoundInProgress([openRoundOne, finalRoundTwo, roundThree], NOW)).toBeNull();
    expect(findFirstOpenRound([openRoundOne, finalRoundTwo, roundThree], NOW)).toBe(3);
  });
});

describe('findPlayersLockedForMove', () => {
  afterEach(() => vi.useRealTimers());
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
    vi.clearAllMocks();
    prismaMocks.league.findUnique.mockResolvedValue({ activeSeasonId: 'season-1' });
    prismaMocks.leagueSettings.findFirst.mockResolvedValue({ competitionRulesVersion: 1 });
    prismaMocks.leagueCompetitionRound.findMany.mockResolvedValue([roundOne, roundTwo, roundThree]);
    prismaMocks.player.findMany.mockResolvedValue([
      { id: 'started', name: 'Started Player', club: 'Carlton' },
      { id: 'later', name: 'Later Player', club: 'Geelong' },
      { id: 'bye', name: 'Bye Player', club: 'Sydney' },
    ]);
    getRoundMatchesResult.mockResolvedValue({
      ok: true,
      matches: [
        match('Carlton', 'Collingwood', '2026-07-17T09:30:00.000Z'),
        match('Geelong', 'Hawthorn', '2026-07-19T04:00:00.000Z'),
        {
          ...match('Essendon', 'Richmond', '2026-07-18T03:00:00.000Z'),
          confirmed_bye_teams: ['Sydney'],
        },
      ],
    });
  });

  it.each(['in_progress', 'final'])(
    'locks a player whose match is %s though its start time is still ahead',
    async (status) => {
      getRoundMatchesResult.mockResolvedValue({
        ok: true,
        matches: [{ ...match('Geelong', 'Hawthorn', '2026-07-19T04:00:00.000Z'), status }],
      });
      // `now` is always taken a moment before the matches are read.
      const now = new Date(NOW.getTime() - 2_000);
      const result = await findPlayersLockedForMove({
        leagueId: 'league-1',
        playerIds: ['later'],
        now,
        nowTakenAt: now.getTime(),
      });

      expect(result.ok && result.lockedPlayers.map((player) => player.playerId)).toContain('later');
      expect(result.ok && hasMoveTimingExpired(result)).toBe(false);
    }
  );

  it("locks a player whose game in the round in progress has started, from the fixture's start time", async () => {
    const result = await findPlayersLockedForMove({
      leagueId: 'league-1',
      playerIds: ['started', 'later', 'bye'],
      now: NOW,
    });

    expect(result).toEqual({
      ok: true,
      lockedPlayers: [{ playerId: 'started', name: 'Started Player' }],
      earlierRounds: [],
      validUntil: new Date('2026-07-19T04:00:00.000Z'),
    });
    expect(getRoundMatchesResult).toHaveBeenCalledWith(2026, 2);
    expect(prismaMocks.leagueCompetitionRound.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { leagueId: 'league-1', seasonId: 'season-1', fixtureVersion: 1 },
      })
    );
  });

  it('locks nothing between rounds, without reading the fixture', async () => {
    prismaMocks.leagueCompetitionRound.findMany.mockResolvedValue([roundOne, roundThree]);

    await expect(
      findPlayersLockedForMove({ leagueId: 'league-1', playerIds: ['started'], now: NOW })
    ).resolves.toEqual({
      ok: true,
      lockedPlayers: [],
      earlierRounds: [],
      validUntil: roundThree.startsAt,
    });
    expect(getRoundMatchesResult).not.toHaveBeenCalled();
  });

  it('locks nothing before the competition is published', async () => {
    prismaMocks.leagueSettings.findFirst.mockResolvedValue({ competitionRulesVersion: 0 });

    await expect(
      findPlayersLockedForMove({ leagueId: 'league-1', playerIds: ['started'], now: NOW })
    ).resolves.toEqual({ ok: true, lockedPlayers: [], earlierRounds: [], validUntil: null });
    expect(prismaMocks.leagueCompetitionRound.findMany).not.toHaveBeenCalled();
  });

  it('stands until the next game of a moved player, with an injected now', async () => {
    // The process clock is a year behind the injected `now`; only the time that passes counts.
    vi.setSystemTime(new Date('2025-01-01T00:00:00.000Z'));
    const lock = await findPlayersLockedForMove({
      leagueId: 'league-1',
      playerIds: ['later'],
      now: new Date('2026-07-19T03:59:58.000Z'),
    });
    if (!lock.ok) throw new Error(lock.error);
    vi.setSystemTime(new Date('2025-01-01T00:00:01.999Z'));
    expect(hasMoveTimingExpired(lock)).toBe(false);
    vi.setSystemTime(new Date('2025-01-01T00:00:02.000Z'));
    expect(hasMoveTimingExpired(lock)).toBe(true);
  });

  it.each([
    // Thursday 23 July 2026: the lock is 7 pm in Sydney, an hour before round three starts.
    ['one by one', {}, {}, '2026-07-23T10:00:00.000Z'],
    ['on Thursday', { lockPolicy: 'THURSDAY_7PM_AEST' }, {}, '2026-07-23T09:00:00.000Z'],
    [
      'at a deadline that overrides Thursday',
      { lockPolicy: 'THURSDAY_7PM_AEST' },
      { fallbackLockAt: new Date('2026-07-22T00:00:00.000Z') },
      '2026-07-22T00:00:00.000Z',
    ],
    [
      'at the stored lock time before any other',
      { lockPolicy: 'THURSDAY_7PM_AEST' },
      { lockedAt: new Date('2026-07-21T00:00:00.000Z') },
      '2026-07-21T00:00:00.000Z',
    ],
  ])('stands until the next round locks %s', async (_, rules, times, expected) => {
    prismaMocks.leagueSettings.findFirst.mockResolvedValue({
      competitionRulesVersion: 1,
      competitionRulesJson: rules,
    });
    prismaMocks.leagueCompetitionRound.findMany.mockResolvedValue([
      roundOne,
      {
        ...roundThree,
        startsAt: new Date('2026-07-23T10:00:00.000Z'),
        lockedAt: null,
        fallbackLockAt: null,
        ...times,
      },
    ]);
    await expect(
      findPlayersLockedForMove({ leagueId: 'league-1', playerIds: ['later'], now: NOW })
    ).resolves.toMatchObject({ lockedPlayers: [], validUntil: new Date(expected) });
    expect(prismaMocks.leagueSettings.findFirst).toHaveBeenCalledOnce();
    expect(prismaMocks.leagueCompetitionRound.findMany).toHaveBeenCalledOnce();
  });

  it('counts the time since `now` was taken, when a long sweep reads it late', async () => {
    const lock = await findPlayersLockedForMove({
      leagueId: 'league-1',
      playerIds: ['later'],
      now: new Date('2026-07-19T03:59:58.000Z'),
      nowTakenAt: Date.now() - 3000,
    });
    if (!lock.ok) throw new Error(lock.error);
    expect(hasMoveTimingExpired(lock)).toBe(true);
  });

  it('holds a player whose game start is unknown once the round has started', async () => {
    prismaMocks.player.findMany.mockResolvedValue([
      { id: 'unknown', name: 'Unknown Club', club: 'Nowhere FC' },
    ]);

    await expect(
      findPlayersLockedForMove({ leagueId: 'league-1', playerIds: ['unknown'], now: NOW })
    ).resolves.toEqual({
      ok: true,
      lockedPlayers: [{ playerId: 'unknown', name: 'Unknown Club' }],
      earlierRounds: [],
      validUntil: roundThree.startsAt,
    });
  });

  it('fails closed when official match timing cannot be read during a round', async () => {
    getRoundMatchesResult.mockResolvedValue({ ok: false, error: new Error('firestore down') });

    await expect(
      findPlayersLockedForMove({ leagueId: 'league-1', playerIds: ['later'], now: NOW })
    ).resolves.toEqual({
      ok: false,
      error: 'Official AFL match timing is temporarily unavailable.',
    });
  });
});

describe('an earlier round a postponed match has kept open', () => {
  const openRoundOne = { ...roundOne, status: 'SCHEDULED' as const, endsAt: null };
  const finalRoundTwo = { ...roundTwo, status: 'FINAL' as const };
  const lockedAt = async (now: string, start: string) => {
    getRoundMatchesResult.mockResolvedValue({
      ok: true,
      matches: [
        match('Carlton', 'Collingwood', '2026-07-09T09:30:00.000Z'),
        match('Geelong', 'Hawthorn', start),
      ],
    });
    const result = await findPlayersLockedForMove({
      leagueId: 'league-1',
      playerIds: ['played', 'postponed'],
      now: new Date(now),
    });
    if (!result.ok) throw new Error(result.error);
    return result.lockedPlayers.map((player) => player.playerId);
  };

  beforeEach(() => {
    vi.clearAllMocks();
    prismaMocks.league.findUnique.mockResolvedValue({ activeSeasonId: 'season-1' });
    prismaMocks.leagueSettings.findFirst.mockResolvedValue({ competitionRulesVersion: 1 });
    prismaMocks.leagueCompetitionRound.findMany.mockResolvedValue([openRoundOne, finalRoundTwo]);
    prismaMocks.player.findMany.mockResolvedValue([
      { id: 'played', name: 'Played', club: 'Carlton' },
      { id: 'postponed', name: 'Postponed', club: 'Geelong' },
    ]);
  });

  it("holds only the players of the postponed match, for a game's length from its start", async () => {
    const start = '2026-07-21T09:00:00.000Z';
    await expect(lockedAt('2026-07-21T08:59:00.000Z', start)).resolves.toEqual([]);
    await expect(lockedAt('2026-07-21T09:00:00.000Z', start)).resolves.toEqual(['postponed']);
    await expect(lockedAt('2026-07-21T11:59:00.000Z', start)).resolves.toEqual(['postponed']);
    await expect(lockedAt('2026-07-21T12:00:00.000Z', start)).resolves.toEqual([]);
  });

  it('stands until the postponed match starts', async () => {
    const now = new Date('2026-07-21T08:59:00.000Z');
    vi.useFakeTimers({ toFake: ['Date'], now });
    try {
      getRoundMatchesResult.mockResolvedValue({
        ok: true,
        matches: [match('Geelong', 'Hawthorn', '2026-07-21T09:00:00.000Z')],
      });
      await expect(
        findPlayersLockedForMove({ leagueId: 'league-1', playerIds: ['postponed'], now })
      ).resolves.toMatchObject({ validUntil: new Date('2026-07-21T09:00:00.000Z') });
    } finally {
      vi.useRealTimers();
    }
  });

  it("holds a match that the next round's start overlaps for a game's length", async () => {
    const start = '2026-07-16T08:00:00.000Z';
    await expect(lockedAt('2026-07-16T10:59:00.000Z', start)).resolves.toEqual(['postponed']);
    await expect(lockedAt('2026-07-16T11:00:00.000Z', start)).resolves.toEqual([]);
  });

  it('fails closed when its match times cannot be read', async () => {
    getRoundMatchesResult.mockResolvedValue({ ok: false, error: new Error('down') });
    await expect(
      findPlayersLockedForMove({ leagueId: 'league-1', playerIds: ['played'], now: NOW })
    ).resolves.toEqual({
      ok: false,
      error: 'Official AFL match timing is temporarily unavailable.',
    });
  });
});

describe('describeLockedPlayers', () => {
  it('names the players and says when they can move', () => {
    expect(describeLockedPlayers([{ playerId: 'a', name: 'Sam Walsh' }])).toBe(
      "Sam Walsh's game has started; he can be moved after the round ends."
    );
    expect(
      describeLockedPlayers([
        { playerId: 'a', name: 'Sam Walsh' },
        { playerId: 'b', name: 'Nick Daicos' },
      ])
    ).toBe(
      'Games have started for Sam Walsh and Nick Daicos; they can be moved after the round ends.'
    );
  });

  it('says a player of a postponed match can move once it ends', () => {
    const sam = { playerId: 'a', name: 'Sam Walsh', untilGameEnds: true as const };
    expect(describeLockedPlayers([sam])).toBe(
      "Sam Walsh's game has started; he can be moved after it ends."
    );
    const nick = { playerId: 'b', name: 'Nick Daicos' };
    expect(describeLockedPlayers([sam, { ...nick, untilGameEnds: true }])).toBe(
      'Games have started for Sam Walsh and Nick Daicos; they can be moved after those games end.'
    );
    expect(describeLockedPlayers([sam, nick])).toBe(
      'Games have started for Sam Walsh and Nick Daicos; they can be moved after the round ends.'
    );
  });

  it('says a started free agent can be picked up after the round ends', () => {
    expect(describeLockedPlayers([{ playerId: 'a', name: 'Sam Walsh' }], 'picked up')).toBe(
      "Sam Walsh's game has started; he can be picked up after the round ends."
    );
  });
});
