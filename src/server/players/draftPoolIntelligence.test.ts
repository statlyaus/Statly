import { describe, expect, it, vi } from 'vitest';

import {
  loadDraftPoolIntelligence,
  normalizeInjuryText,
  resolveClubByeRounds,
  type DraftPoolIntelligenceClient,
} from './draftPoolIntelligence';

describe('draftPoolIntelligence', () => {
  it('computes consensus ADP from completed multi-round drafts in the target season and falls back to the prior season only', async () => {
    const pickGroupBy = vi
      .fn()
      // First call: target season 2027 has no completed drafts yet
      .mockResolvedValueOnce([])
      // Fallback call: 2026 completed multi-round drafts
      .mockResolvedValueOnce([
        { playerId: 'p-daicos', _avg: { overall: 2.3333 }, _count: { _all: 6 } },
        { playerId: 'p-gawn', _avg: { overall: 9.75 }, _count: { _all: 4 } },
      ]);

    const client: DraftPoolIntelligenceClient = {
      pick: { groupBy: pickGroupBy },
      draft: { findMany: vi.fn().mockResolvedValue([]) },
      leagueRosterPlayer: { groupBy: vi.fn().mockResolvedValue([]) },
      aflMatch: { findMany: vi.fn().mockResolvedValue([]) },
    };

    const result = await loadDraftPoolIntelligence(
      { statsSeason: 2026, targetSeasonYear: 2027 },
      client
    );

    expect(pickGroupBy).toHaveBeenCalledTimes(2);
    expect(pickGroupBy.mock.calls[0]?.[0]).toMatchObject({
      by: ['playerId'],
      where: {
        draft: {
          status: 'COMPLETED',
          totalPicks: { gte: 10 },
          season: { year: 2027 },
        },
      },
    });
    expect(pickGroupBy.mock.calls[1]?.[0]).toMatchObject({
      where: { draft: { season: { year: 2026 } } },
    });
    expect(result.adpByPlayerId.get('p-daicos')).toEqual({ adp: 2.3, draftCount: 6 });
    expect(result.adpByPlayerId.get('p-gawn')).toEqual({ adp: 9.8, draftCount: 4 });
  });

  it('computes rostered percentage across active leagues with completed active-season drafts', async () => {
    const client: DraftPoolIntelligenceClient = {
      pick: { groupBy: vi.fn().mockResolvedValue([]) },
      draft: {
        findMany: vi
          .fn()
          .mockResolvedValue([
            { leagueId: 'l-1' },
            { leagueId: 'l-2' },
            { leagueId: 'l-3' },
            { leagueId: 'l-4' },
          ]),
      },
      leagueRosterPlayer: {
        groupBy: vi.fn().mockResolvedValue([
          { playerId: 'p-daicos', _count: { _all: 4 } },
          { playerId: 'p-sleeper', _count: { _all: 1 } },
        ]),
      },
      aflMatch: { findMany: vi.fn().mockResolvedValue([]) },
    };

    const result = await loadDraftPoolIntelligence(
      { statsSeason: 2026, targetSeasonYear: 2027 },
      client
    );

    expect(client.draft?.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          season: { year: 2027, activeForLeague: { isNot: null } },
        }),
      })
    );
    expect(result.rosteredPctByPlayerId.get('p-daicos')).toBe(100);
    expect(result.rosteredPctByPlayerId.get('p-sleeper')).toBe(25);
  });

  it('extracts club bye rounds from upcoming fixtures and normalizes club display aliases', async () => {
    const aflMatchFindMany = vi
      .fn()
      .mockImplementation(async ({ where }: { where: { season: number } }) => {
        if (where.season === 2027) {
          return [
            { roundNumber: 12, homeTeam: 'Collingwood', awayTeam: 'Carlton' },
            { roundNumber: 12, homeTeam: 'Sydney Swans', awayTeam: 'Brisbane Lions' },
            { roundNumber: 13, homeTeam: 'Carlton', awayTeam: 'Sydney Swans' },
            // Collingwood and Brisbane Lions do not play in Round 13 -> Bye R13
          ];
        }
        return [];
      });

    const client: DraftPoolIntelligenceClient = {
      pick: { groupBy: vi.fn().mockResolvedValue([]) },
      draft: { findMany: vi.fn().mockResolvedValue([]) },
      leagueRosterPlayer: { groupBy: vi.fn().mockResolvedValue([]) },
      aflMatch: { findMany: aflMatchFindMany },
    };

    const result = await loadDraftPoolIntelligence(
      { statsSeason: 2026, targetSeasonYear: 2027 },
      client
    );

    expect(resolveClubByeRounds(result.byeRoundsByClub, 'Collingwood')).toEqual([13]);
    expect(resolveClubByeRounds(result.byeRoundsByClub, 'Brisbane')).toEqual([13]);
    expect(resolveClubByeRounds(result.byeRoundsByClub, 'Brisbane Lions')).toEqual([13]);
    expect(resolveClubByeRounds(result.byeRoundsByClub, 'Carlton')).toEqual([]);

    // No 2028 fixture yet: no byes, never last season's.
    const noFixture = await loadDraftPoolIntelligence(
      { statsSeason: 2027, targetSeasonYear: 2028 },
      client
    );
    expect(noFixture.byeRoundsByClub.size).toBe(0);
  });

  it('degrades safely to empty maps when partial test mocks omit optional Prisma delegates', async () => {
    const result = await loadDraftPoolIntelligence({ statsSeason: 2026 }, {});
    expect(result.adpByPlayerId.size).toBe(0);
    expect(result.rosteredPctByPlayerId.size).toBe(0);
    expect(result.byeRoundsByClub.size).toBe(0);
  });

  it('normalizes raw Footywire injury diagnosis and return labels', () => {
    expect(normalizeInjuryText('  Hamstring   strain ')).toBe('Hamstring strain');
    expect(normalizeInjuryText('2-3 weeks')).toBe('2-3 weeks');
    expect(normalizeInjuryText(' - ')).toBeUndefined();
    expect(normalizeInjuryText('')).toBeUndefined();
    expect(normalizeInjuryText(null)).toBeUndefined();
  });
});
