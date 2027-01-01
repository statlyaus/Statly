import { describe, expect, it } from 'vitest';

import {
  buildRankingsHref,
  computeWorkbenchRows,
  formatRankDelta,
  formatZScore,
  isDualPositionPlayer,
  normalizeRankingsWindow,
  togglePuntedCategory,
  type RankingsWorkbenchPlayer,
} from '../rankingsWorkbenchModel';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';

function makePlayer(
  overrides: Partial<RankingsWorkbenchPlayer> &
    Pick<RankingsWorkbenchPlayer, 'playerId' | 'playerName'>
): RankingsWorkbenchPlayer {
  return {
    team: 'Geelong',
    position: 'MID',
    games: 10,
    overall: 0,
    rank: 1,
    categories: {},
    ...overrides,
  };
}

describe('rankingsWorkbenchModel', () => {
  it('normalises window query values and falls back to season', () => {
    expect(normalizeRankingsWindow('season')).toBe('season');
    expect(normalizeRankingsWindow('last3')).toBe('last3');
    expect(normalizeRankingsWindow('last5')).toBe('last5');
    expect(normalizeRankingsWindow('last10')).toBe('last10');
    expect(normalizeRankingsWindow('last99')).toBe('season');
    expect(normalizeRankingsWindow(undefined)).toBe('season');
    expect(normalizeRankingsWindow(null)).toBe('season');
  });

  it('builds clean rankings URLs omitting default period and empty league', () => {
    expect(buildRankingsHref({ season: 2026, period: 'season', leagueId: null })).toBe(
      '/rankings?season=2026'
    );
    expect(buildRankingsHref({ season: 2026, period: 'last5', leagueId: null })).toBe(
      '/rankings?season=2026&period=last5'
    );
    expect(buildRankingsHref({ season: 2026, period: 'last3', leagueId: 'lg_1' })).toBe(
      '/rankings?season=2026&period=last3&league=lg_1'
    );
    expect(buildRankingsHref({ season: null, period: 'season', leagueId: null })).toBe('/rankings');
  });

  it('detects dual-position players (DPP)', () => {
    expect(isDualPositionPlayer('DEF/MID')).toBe(true);
    expect(isDualPositionPlayer('MID/FWD')).toBe(true);
    expect(isDualPositionPlayer('MID')).toBe(false);
    expect(isDualPositionPlayer('DEF/DEF')).toBe(false);
    expect(isDualPositionPlayer('')).toBe(false);
    expect(isDualPositionPlayer(null)).toBe(false);
  });

  it('toggles punted categories while always keeping at least one active category', () => {
    const active: FantasyCategoryKey[] = ['goals', 'tackles', 'clearances'];

    const afterOne = togglePuntedCategory([], 'goals', active);
    expect(afterOne).toEqual(['goals']);

    const afterTwo = togglePuntedCategory(afterOne, 'tackles', active);
    expect(afterTwo).toEqual(['goals', 'tackles']);

    // Cannot punt the last remaining active category
    const blocked = togglePuntedCategory(afterTwo, 'clearances', active);
    expect(blocked).toEqual(['goals', 'tackles']);

    // Can un-punt an already punted category
    const unpunted = togglePuntedCategory(afterTwo, 'goals', active);
    expect(unpunted).toEqual(['tackles']);
  });

  it('keeps punts of categories another league uses while toggling this one', () => {
    expect(togglePuntedCategory(['hitouts', 'goals'], 'tackles', ['goals', 'tackles'])).toEqual([
      'hitouts',
      'goals',
    ]);
    expect(togglePuntedCategory(['hitouts'], 'goals', ['goals', 'tackles'])).toEqual([
      'hitouts',
      'goals',
    ]);
  });

  it('recomputes overall Z, re-ranks 1..N, and reports signed rank movement when punting', () => {
    const categories: FantasyCategoryKey[] = ['goals', 'tackles', 'hitouts'];
    const players: RankingsWorkbenchPlayer[] = [
      makePlayer({
        playerId: 'p1',
        playerName: 'Ruck King',
        position: 'RUC',
        games: 12,
        rank: 1,
        overall: 3.0,
        categories: {
          goals: { perGame: 0.2, zScore: -0.5 },
          tackles: { perGame: 2.0, zScore: -0.5 },
          hitouts: { perGame: 42.0, zScore: 4.0 },
        },
      }),
      makePlayer({
        playerId: 'p2',
        playerName: 'Mid Star',
        position: 'DEF/MID',
        games: 12,
        rank: 2,
        overall: 2.0,
        categories: {
          goals: { perGame: 1.4, zScore: 1.2 },
          tackles: { perGame: 6.5, zScore: 1.8 },
          hitouts: { perGame: 0.0, zScore: -1.0 },
        },
      }),
      makePlayer({
        playerId: 'p3',
        playerName: 'Forward Sniper',
        position: 'FWD',
        games: 4,
        rank: 3,
        overall: 0.5,
        categories: {
          goals: { perGame: 2.8, zScore: 2.0 },
          tackles: { perGame: 1.5, zScore: -0.5 },
          hitouts: { perGame: 0.0, zScore: -1.0 },
        },
      }),
    ];

    const rows = computeWorkbenchRows({
      players,
      categories,
      puntedCategories: ['hitouts'],
      positionFilter: 'ALL',
      dppOnly: false,
      minGames: 0,
      query: '',
      sortKey: 'rank',
      sortDir: 'asc',
    });

    expect(
      rows.map((r) => ({
        id: r.player.playerId,
        rank: r.effectiveRank,
        delta: r.rankDelta,
        overall: Number(r.effectiveOverall.toFixed(1)),
      }))
    ).toEqual([
      { id: 'p2', rank: 1, delta: 1, overall: 3.0 },
      { id: 'p3', rank: 2, delta: 1, overall: 1.5 },
      { id: 'p1', rank: 3, delta: -2, overall: -1.0 },
    ]);
  });

  it('filters by DPP, minimum games, position, and search without distorting punted rank', () => {
    const categories: FantasyCategoryKey[] = ['goals', 'hitouts'];
    const players: RankingsWorkbenchPlayer[] = [
      makePlayer({
        playerId: 'p1',
        playerName: 'Solo Mid',
        position: 'MID',
        games: 12,
        rank: 1,
        overall: 2.0,
        categories: {
          goals: { perGame: 2.0, zScore: 2.0 },
          hitouts: { perGame: 0, zScore: 0 },
        },
      }),
      makePlayer({
        playerId: 'p2',
        playerName: 'Dual Swing',
        position: 'DEF/MID',
        games: 6,
        rank: 2,
        overall: 1.0,
        categories: {
          goals: { perGame: 1.5, zScore: 1.0 },
          hitouts: { perGame: 0, zScore: 0 },
        },
      }),
      makePlayer({
        playerId: 'p3',
        playerName: 'Short Sample DPP',
        position: 'MID/FWD',
        games: 2,
        rank: 3,
        overall: 0.5,
        categories: {
          goals: { perGame: 1.0, zScore: 0.5 },
          hitouts: { perGame: 0, zScore: 0 },
        },
      }),
    ];

    const rows = computeWorkbenchRows({
      players,
      categories,
      puntedCategories: ['hitouts'],
      positionFilter: 'ALL',
      dppOnly: true,
      minGames: 5,
      query: '',
      sortKey: 'rank',
      sortDir: 'asc',
    });

    expect(rows.map((r) => [r.player.playerId, r.effectiveRank])).toEqual([['p2', 2]]);
  });

  it('sorts category columns by zScore (honouring LOW_WINS) with missing values last', () => {
    const categories: FantasyCategoryKey[] = ['turnovers'];
    const players: RankingsWorkbenchPlayer[] = [
      makePlayer({
        playerId: 'p-clean',
        playerName: 'Clean User',
        rank: 1,
        overall: 1.5,
        categories: {
          // LOW_WINS: lower perGame -> higher zScore
          turnovers: { perGame: 1.2, zScore: 1.5 },
        },
      }),
      makePlayer({
        playerId: 'p-messy',
        playerName: 'Turnover Prone',
        rank: 2,
        overall: -1.2,
        categories: {
          turnovers: { perGame: 5.8, zScore: -1.2 },
        },
      }),
      makePlayer({
        playerId: 'p-missing',
        playerName: 'No Data',
        rank: 3,
        overall: 0,
        categories: {
          turnovers: { perGame: null, zScore: null },
        },
      }),
    ];

    const desc = computeWorkbenchRows({
      players,
      categories,
      puntedCategories: [],
      positionFilter: 'ALL',
      dppOnly: false,
      minGames: 0,
      query: '',
      sortKey: 'turnovers',
      sortDir: 'desc',
    });
    expect(desc.map((r) => r.player.playerId)).toEqual(['p-clean', 'p-messy', 'p-missing']);

    const asc = computeWorkbenchRows({
      players,
      categories,
      puntedCategories: [],
      positionFilter: 'ALL',
      dppOnly: false,
      minGames: 0,
      query: '',
      sortKey: 'turnovers',
      sortDir: 'asc',
    });
    expect(asc.map((r) => r.player.playerId)).toEqual(['p-messy', 'p-clean', 'p-missing']);
  });

  it('formats signed rank deltas and z-scores cleanly', () => {
    expect(formatRankDelta(14)).toBe('up 14');
    expect(formatRankDelta(-8)).toBe('down 8');
    expect(formatRankDelta(0)).toBeNull();

    expect(formatZScore(1.24)).toBe('+1.2');
    expect(formatZScore(-0.56)).toBe('−0.6');
    expect(formatZScore(-0.02)).toBe('0.0');
    expect(formatZScore(0)).toBe('0.0');
  });
});
