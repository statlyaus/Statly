import { describe, expect, it } from 'vitest';

import {
  buildHeadToHeadComparison,
  MAX_COMPARISON_PLAYERS,
  toggleComparisonPlayerId,
} from './playerComparisonModel';
import { projectPlayersForResearch } from './playerResearchModel';

describe('toggleComparisonPlayerId', () => {
  it('adds and removes player IDs while capping pinned comparison targets at four', () => {
    let pinned: string[] = [];
    pinned = toggleComparisonPlayerId(pinned, 'p1');
    pinned = toggleComparisonPlayerId(pinned, 'p2');
    pinned = toggleComparisonPlayerId(pinned, 'p3');
    pinned = toggleComparisonPlayerId(pinned, 'p4');
    expect(pinned).toEqual(['p1', 'p2', 'p3', 'p4']);
    expect(pinned).toHaveLength(MAX_COMPARISON_PLAYERS);

    // 5th player is ignored while full
    expect(toggleComparisonPlayerId(pinned, 'p5')).toEqual(['p1', 'p2', 'p3', 'p4']);

    // Unpinning frees a slot
    pinned = toggleComparisonPlayerId(pinned, 'p2');
    expect(pinned).toEqual(['p1', 'p3', 'p4']);
  });
});

describe('buildHeadToHeadComparison', () => {
  const rawPlayers = [
    {
      id: 'daicos',
      name: 'Nick Daicos',
      club: 'Collingwood',
      position: 'DEF/MID',
      previousPosition: 'MID',
      isAvailable: true,
      gamesPlayed: 22,
      statsSeason: 2026,
      stats: { goals: 1.0, tackles: 4.5, turnovers: 4.2, scoreInvolvements: 7.5 },
      seasonTotals: { goals: 22, tackles: 99, turnovers: 92, scoreInvolvements: 165 },
      statlyZScore: 4.1,
      statlyZBreakdown: [
        { category: 'goals' as const, value: 1.0, zScore: 1.1 },
        { category: 'tackles' as const, value: 4.5, zScore: 1.8 },
        { category: 'turnovers' as const, value: 4.2, zScore: -0.6 },
        { category: 'scoreInvolvements' as const, value: 7.5, zScore: 1.8 },
      ],
      statlyZMissingCategories: [],
    },
    {
      id: 'houston',
      name: 'Dan Houston',
      club: 'Collingwood',
      seasonClub: 'Port Adelaide',
      position: 'DEF',
      isAvailable: true,
      gamesPlayed: 14,
      statsSeason: 2026,
      stats: { goals: 1.2, tackles: 3.2, turnovers: 2.1, scoreInvolvements: 7.5 },
      seasonTotals: { goals: 17, tackles: 45, turnovers: 29, scoreInvolvements: 105 },
      statlyZScore: 3.4,
      statlyZBreakdown: [
        { category: 'goals' as const, value: 1.2, zScore: 1.4 },
        { category: 'tackles' as const, value: 3.2, zScore: 0.2 },
        { category: 'turnovers' as const, value: 2.1, zScore: 0.9 },
        { category: 'scoreInvolvements' as const, value: 7.5, zScore: 1.8 },
      ],
      statlyZMissingCategories: [],
    },
  ];

  it('awards outright category wins, handles LOW_WINS directions, records ties without inflating wins, and skips punted categories', () => {
    const projected = projectPlayersForResearch(rawPlayers, {
      statSeason: 2026,
      puntedCategories: ['tackles'],
    });

    const perGameComparison = buildHeadToHeadComparison({
      players: projected,
      categories: ['goals', 'tackles', 'turnovers', 'scoreInvolvements'],
      categoryDirections: { turnovers: 'LOW_WINS' },
      puntedCategories: ['tackles'],
      statBasis: 'perGame',
    });

    expect(perGameComparison.activeCategoryCount).toBe(3);

    const daicosSummary = perGameComparison.players.find((p) => p.player.id === 'daicos')!;
    const houstonSummary = perGameComparison.players.find((p) => p.player.id === 'houston')!;

    // Per game with tackles punted:
    // - goals: Houston 1.2 > Daicos 1.0 -> Houston wins
    // - tackles: punted -> neither wins
    // - turnovers (LOW_WINS): Houston 2.1 < Daicos 4.2 -> Houston wins
    // - scoreInvolvements: tied 7.5 == 7.5 -> tie for both, 0 wins
    expect(houstonSummary.categoryWins).toBe(2);
    expect(houstonSummary.categoryTies).toBe(1);
    expect(daicosSummary.categoryWins).toBe(0);
    expect(daicosSummary.categoryTies).toBe(1);

    // Punted Statly Z: Houston (1.4 + 0.9 + 1.8 = 4.1) > Daicos (1.1 - 0.6 + 1.8 = 2.3)
    expect(houstonSummary.isOverallLeader).toBe(true);
    expect(daicosSummary.isOverallLeader).toBe(false);
    expect(daicosSummary.positionChange.transitionLabel).toBe('MID → DEF/MID');
    expect(houstonSummary.clubChange?.badgeLabel).toBe('Ex-PA');

    const scoreInvRow = perGameComparison.rows.find((r) => r.category === 'scoreInvolvements')!;
    expect(scoreInvRow.cells.every((cell) => cell.isTiedTop && !cell.isWinner)).toBe(true);

    // Switching to Season totals flips goals (Daicos 22 > Houston 17) and scoreInvolvements (165 > 105)
    const totalsComparison = buildHeadToHeadComparison({
      players: projected,
      categories: ['goals', 'tackles', 'turnovers', 'scoreInvolvements'],
      categoryDirections: { turnovers: 'LOW_WINS' },
      puntedCategories: ['tackles'],
      statBasis: 'totals',
    });
    const daicosTotals = totalsComparison.players.find((p) => p.player.id === 'daicos')!;
    const houstonTotals = totalsComparison.players.find((p) => p.player.id === 'houston')!;
    expect(daicosTotals.categoryWins).toBe(2); // goals (22 vs 17), scoreInvolvements (165 vs 105)
    expect(houstonTotals.categoryWins).toBe(1); // turnovers LOW_WINS (29 vs 92)
  });

  it('tracks positional VORP leaders, TOG%, ADP delta, rostered share, bye badges, and injury diagnosis summaries', () => {
    const projected = projectPlayersForResearch(
      [
        {
          ...rawPlayers[0]!,
          adp: 3.0,
          rosteredPct: 98,
          byeRounds: [13],
          timeOnGroundPct: 87.5,
        },
        {
          id: 'gawn',
          name: 'Max Gawn',
          club: 'Melbourne',
          position: 'RUC',
          adp: 16.0,
          rosteredPct: 94,
          byeRounds: [14],
          timeOnGroundPct: 85.0,
          injuryStatus: 'questionable' as const,
          injuryDetail: 'Ankle soreness',
          injuryReturn: 'Test',
          isAvailable: true,
          gamesPlayed: 21,
          statsSeason: 2026,
          stats: { goals: 0.6, tackles: 3.5, turnovers: 2.0, scoreInvolvements: 5.5 },
          seasonTotals: { goals: 13, tackles: 74, turnovers: 42, scoreInvolvements: 116 },
          statlyZScore: 3.4,
          statlyZBreakdown: [
            { category: 'goals' as const, value: 0.6, zScore: 0.4 },
            { category: 'tackles' as const, value: 3.5, zScore: 1.5 },
            { category: 'turnovers' as const, value: 2.0, zScore: 1.0 },
            { category: 'scoreInvolvements' as const, value: 5.5, zScore: 0.5 },
          ],
          statlyZMissingCategories: [],
        },
        {
          id: 'mid-rep',
          name: 'Mid Replacement',
          club: 'Sydney',
          position: 'MID',
          isAvailable: true,
          gamesPlayed: 20,
          statsSeason: 2026,
          stats: { goals: 0.5 },
          seasonTotals: { goals: 10 },
          statlyZScore: 2.5,
          statlyZBreakdown: [{ category: 'goals' as const, value: 0.5, zScore: 2.5 }],
          statlyZMissingCategories: [],
        },
        {
          id: 'def-rep',
          name: 'Def Replacement',
          club: 'Carlton',
          position: 'DEF',
          isAvailable: true,
          gamesPlayed: 20,
          statsSeason: 2026,
          stats: { goals: 0.4 },
          seasonTotals: { goals: 8 },
          statlyZScore: 2.2,
          statlyZBreakdown: [{ category: 'goals' as const, value: 0.4, zScore: 2.2 }],
          statlyZMissingCategories: [],
        },
        {
          id: 'ruc-rep',
          name: 'Ruc Replacement',
          club: 'Hawthorn',
          position: 'RUC',
          isAvailable: true,
          gamesPlayed: 15,
          statsSeason: 2026,
          stats: { goals: 0.1 },
          seasonTotals: { goals: 2 },
          statlyZScore: -0.8,
          statlyZBreakdown: [{ category: 'goals' as const, value: 0.1, zScore: -0.8 }],
          statlyZMissingCategories: [],
        },
      ],
      {
        statSeason: 2026,
        vorpConfig: {
          teamCount: 1,
          positionLimits: { DEF: 1, MID: 1, RUC: 1, FWD: 1 },
        },
      }
    );

    const compared = buildHeadToHeadComparison({
      players: [projected[0]!, projected[1]!],
      categories: ['goals', 'tackles'],
      statBasis: 'perGame',
    });

    const daicos = compared.players.find((p) => p.player.id === 'daicos')!;
    const gawn = compared.players.find((p) => p.player.id === 'gawn')!;

    // Daicos leads raw Z (4.1 > 3.4), while Gawn leads VORP (4.2 > 1.9)!
    expect(daicos.isOverallLeader).toBe(true);
    expect(gawn.isVorpLeader).toBe(true);
    expect(daicos.isVorpLeader).toBe(false);
    expect(gawn.vorpScore).toBe(4.2);
    expect(gawn.byeBadge).toBe('Bye R14');
    expect(gawn.injurySummary).toBe('Test: Ankle soreness');
    expect(gawn.timeOnGroundPct).toBe(85);
    expect(gawn.adp).toBe(16);
    expect(gawn.rosteredPct).toBe(94);
  });
});
