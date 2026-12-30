import { beforeEach, describe, expect, it, vi } from 'vitest';

const prismaMock = vi.hoisted(() => ({
  aflMatch: { findMany: vi.fn() },
  playerMatchStat: { findMany: vi.fn() },
}));

vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }));

import { getLiveMatchDataResult } from './etlRoundData';

describe('getLiveMatchDataResult', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('reads the in-progress matches and only their player stats', async () => {
    prismaMock.aflMatch.findMany.mockResolvedValue([
      {
        matchUid: 'm1',
        season: 2026,
        roundNumber: 7,
        homeTeam: 'Geelong',
        awayTeam: 'Hawthorn',
        venue: 'M.C.G.',
        startTimeUtc: new Date('2026-04-25T04:00:00.000Z'),
        status: 'in_progress',
        confirmedByeTeamsJson: [],
        dataSource: 'footywire_fitzroy',
      },
      {
        matchUid: 'm2',
        season: 2026,
        roundNumber: 7,
        homeTeam: 'Carlton',
        awayTeam: 'Collingwood',
        venue: 'M.C.G.',
        startTimeUtc: new Date('2026-04-25T04:30:00.000Z'),
        status: 'in_progress',
        confirmedByeTeamsJson: [],
        dataSource: 'footywire_fitzroy',
      },
    ]);
    prismaMock.playerMatchStat.findMany.mockResolvedValue([
      {
        footywirePlayerUid: 'ply_a',
        playerId: 'player-1',
        matchUid: 'm1',
        playerName: 'A Player',
        team: 'Geelong',
        season: 2026,
        roundNumber: 7,
        dataSource: 'footywire_fitzroy',
        lastUpdatedAt: new Date('2026-04-25T05:10:00.000Z'),
        statsJson: { goals: 2, tackles: null },
      },
    ]);

    const result = await getLiveMatchDataResult();

    expect(prismaMock.aflMatch.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: 'in_progress' } })
    );
    expect(prismaMock.playerMatchStat.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { matchUid: { in: ['m1', 'm2'] } } })
    );
    expect(result).toEqual({
      ok: true,
      matches: [
        expect.objectContaining({ match_uid: 'm1', status: 'in_progress' }),
        expect.objectContaining({ match_uid: 'm2', status: 'in_progress' }),
      ],
      stats: [
        {
          player_uid: 'ply_a',
          player_id: 'player-1',
          match_uid: 'm1',
          player_name: 'A Player',
          team: 'Geelong',
          season: 2026,
          round_number: 7,
          source: 'footywire_fitzroy',
          last_seen_at: '2026-04-25T05:10:00.000Z',
          stats: { goals: 2, tackles: null },
        },
      ],
    });
  });

  it('does not read player stats when no match is in progress', async () => {
    prismaMock.aflMatch.findMany.mockResolvedValue([]);

    const result = await getLiveMatchDataResult();

    expect(prismaMock.aflMatch.findMany).toHaveBeenCalledTimes(1);
    expect(prismaMock.playerMatchStat.findMany).not.toHaveBeenCalled();
    expect(result).toEqual({ ok: true, matches: [], stats: [] });
  });

  it('fails closed when the stats read fails, instead of showing matches with no stats', async () => {
    prismaMock.aflMatch.findMany.mockResolvedValue([
      {
        matchUid: 'm1',
        season: 2026,
        roundNumber: 7,
        homeTeam: 'Geelong',
        awayTeam: 'Hawthorn',
        venue: 'M.C.G.',
        startTimeUtc: new Date('2026-04-25T04:00:00.000Z'),
        status: 'in_progress',
        confirmedByeTeamsJson: [],
        dataSource: 'footywire_fitzroy',
      },
    ]);
    prismaMock.playerMatchStat.findMany.mockRejectedValue(new Error('db down'));

    const result = await getLiveMatchDataResult();

    expect(result.ok).toBe(false);
  });
});
