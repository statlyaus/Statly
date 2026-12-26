import { beforeEach, describe, expect, it, vi } from 'vitest';

const prismaMock = vi.hoisted(() => ({
  playerMatchStat: { findMany: vi.fn() },
  aflMatch: { findMany: vi.fn() },
  aflMatchResult: { findMany: vi.fn() },
}));

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }));

import { UNLISTED_DATA_SOURCE } from '../../../etl/fixtureIngest';

import { getRoundMatchesResult, getRoundPlayerStatsResult } from './etlRoundData';

describe('etlRoundData (PostgreSQL)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    prismaMock.aflMatchResult.findMany.mockResolvedValue([]);
  });

  it('queries PostgreSQL PlayerMatchStat by season and roundNumber', async () => {
    const updatedAt = new Date('2026-04-25T05:10:00.000Z');
    prismaMock.playerMatchStat.findMany.mockResolvedValue([
      {
        matchUid: '2026-R7-CAR-COL',
        footywirePlayerUid: 'ply_test_player',
        playerName: 'Test Player',
        team: 'Carlton',
        teamAbbr: 'CAR',
        season: 2026,
        roundNumber: 7,
        dataSource: 'footywire_fitzroy',
        lastUpdatedAt: updatedAt,
        statsJson: { goals: 2, tackles: 5 },
      },
    ]);

    const result = await getRoundPlayerStatsResult(2026, 7);

    expect(prismaMock.playerMatchStat.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { season: 2026, roundNumber: 7 },
      })
    );
    expect(result).toEqual({
      ok: true,
      stats: [
        {
          match_uid: '2026-R7-CAR-COL',
          player_uid: 'ply_test_player',
          player_name: 'Test Player',
          team: 'Carlton',
          team_abbr: 'CAR',
          season: 2026,
          round_number: 7,
          source: 'footywire_fitzroy',
          last_seen_at: '2026-04-25T05:10:00.000Z',
          stats: { goals: 2, tackles: 5 },
        },
      ],
    });
  });

  it('queries PostgreSQL AflMatch by season and roundNumber', async () => {
    prismaMock.aflMatch.findMany.mockResolvedValue([
      {
        matchUid: '2026-R7-CAR-COL',
        season: 2026,
        roundNumber: 7,
        homeTeam: 'Carlton',
        awayTeam: 'Collingwood',
        venue: 'M.C.G.',
        startTimeUtc: new Date('2026-04-25T05:00:00.000Z'),
        status: 'final',
        confirmedByeTeamsJson: ['Adelaide'],
        dataSource: 'footywire_fitzroy',
      },
    ]);

    const result = await getRoundMatchesResult(2026, 7);

    expect(prismaMock.aflMatch.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { season: 2026, roundNumber: 7, dataSource: { not: UNLISTED_DATA_SOURCE } },
      })
    );
    expect(result).toEqual({
      ok: true,
      matches: [
        {
          match_uid: '2026-R7-CAR-COL',
          season: 2026,
          round_number: 7,
          home_team: 'Carlton',
          away_team: 'Collingwood',
          venue: 'M.C.G.',
          start_time_utc: '2026-04-25T05:00:00.000Z',
          status: 'final',
          confirmed_bye_teams: ['Adelaide'],
        },
      ],
    });
  });
});
