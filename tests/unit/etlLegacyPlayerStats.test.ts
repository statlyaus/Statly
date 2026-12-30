import { describe, expect, it } from 'vitest';

import { transformToLegacyPlayerStats, type ETLPlayerStats } from '@/lib/etlIntegration';

const row = (stats: ETLPlayerStats['stats']): ETLPlayerStats => ({
  match_uid: 'm-1',
  player_uid: 'ply_nick_daicos',
  player_name: 'Nick Daicos',
  team: 'Collingwood',
  season: 2026,
  round_number: 3,
  source: 'footywire',
  last_seen_at: '2026-04-01T00:00:00Z',
  stats,
});

describe('Match Centre player stats', () => {
  it('reads the nine categories from the keys the ETL writes', () => {
    const [player] = transformToLegacyPlayerStats([
      row({
        goals: 2,
        score_involvements: 7,
        metres_gained: 480,
        contested_possessions: 12,
        clearances: 6,
        tackles: 5,
        intercepts: 3,
        contested_marks: 1,
        disposal_efficiency: 78.5,
        hit_outs: 9,
      }),
    ]);

    expect(player.categories).toEqual({
      goals: 2,
      scoreInvolvements: 7,
      metresGained: 480,
      contestedPossessions: 12,
      clearances: 6,
      tackles: 5,
      intercepts: 3,
      contestedMarks: 1,
      disposalEffPct: 78.5,
    });
    expect(player.hitouts).toBe(9);
  });

  it('carries the Statly player when the stat row is linked to one', () => {
    expect(transformToLegacyPlayerStats([row({})])[0].playerId).toBeNull();
    expect(transformToLegacyPlayerStats([{ ...row({}), player_id: 'player-1' }])[0].playerId).toBe(
      'player-1'
    );
  });

  it('keeps an unreported stat as null, not 0, and computes no points score', () => {
    const [player] = transformToLegacyPlayerStats([row({ goals: 0, tackles: null })]);

    expect(player.categories.goals).toBe(0);
    expect(player.categories.tackles).toBeNull();
    expect(player.categories.intercepts).toBeNull();
    expect(player.hitouts).toBeNull();
    expect(player).not.toHaveProperty('fantasyScore');
  });
});
