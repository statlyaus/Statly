import { describe, expect, it } from 'vitest';

import type { DraftPlayer } from '@/types/draft';

import {
  filterResearchPlayers,
  formatSeasonOptionLabel,
  isSeasonCachedLocally,
  projectPlayersForResearch,
  resolveTransferSourceClub,
} from './playerResearchModel';
import { sortDraftPlayers } from './sortDraftPlayers';

const samplePlayers: DraftPlayer[] = [
  {
    id: 'daicos',
    name: 'Nick Daicos',
    club: 'Collingwood',
    position: 'DEF/MID',
    previousPosition: 'MID',
    isAvailable: true,
    gamesPlayed: 22,
    statsSeason: 2026,
    stats: { goals: 1.0, tackles: 4.5, disposalEffPct: 76.0 },
    seasonTotals: { goals: 22, tackles: 99, disposalEffPct: 76.0 },
    statlyZScore: 4.2,
    statlyZBreakdown: [
      { category: 'goals', value: 1.0, zScore: 1.2 },
      { category: 'tackles', value: 4.5, zScore: 1.5 },
      { category: 'disposalEffPct', value: 76.0, zScore: 1.5 },
    ],
    statlyZMissingCategories: [],
    recentSeasons: [
      {
        season: 2026,
        club: 'Collingwood',
        gamesPlayed: 22,
        stats: { goals: 1.0, tackles: 4.5, disposalEffPct: 76.0 },
        seasonTotals: { goals: 22, tackles: 99, disposalEffPct: 76.0 },
        statlyZScore: 4.2,
        statlyZBreakdown: [
          { category: 'goals', value: 1.0, zScore: 1.2 },
          { category: 'tackles', value: 4.5, zScore: 1.5 },
          { category: 'disposalEffPct', value: 76.0, zScore: 1.5 },
        ],
        statlyZMissingCategories: [],
      },
      {
        season: 2025,
        club: 'Collingwood',
        gamesPlayed: 23,
        stats: { goals: 0.9, tackles: 4.0, disposalEffPct: 74.0 },
        seasonTotals: { goals: 21, tackles: 92, disposalEffPct: 74.0 },
        statlyZScore: 3.0,
        statlyZBreakdown: [
          { category: 'goals', value: 0.9, zScore: 0.8 },
          { category: 'tackles', value: 4.0, zScore: 1.2 },
          { category: 'disposalEffPct', value: 74.0, zScore: 1.0 },
        ],
        statlyZMissingCategories: [],
      },
      {
        season: 2024,
        club: 'Collingwood',
        gamesPlayed: 23,
        stats: { goals: 0.8, tackles: 3.8, disposalEffPct: 73.5 },
        seasonTotals: { goals: 18, tackles: 87, disposalEffPct: 73.5 },
        statlyZScore: 2.5,
        statlyZBreakdown: [
          { category: 'goals', value: 0.8, zScore: 0.5 },
          { category: 'tackles', value: 3.8, zScore: 1.0 },
          { category: 'disposalEffPct', value: 73.5, zScore: 1.0 },
        ],
        statlyZMissingCategories: [],
      },
    ],
  },
  {
    id: 'houston',
    name: 'Dan Houston',
    club: 'Collingwood',
    position: 'DEF',
    previousPosition: null,
    injuryStatus: 'questionable',
    isAvailable: true,
    gamesPlayed: 8,
    statsSeason: 2026,
    stats: { goals: 1.5, tackles: 3.0, disposalEffPct: 81.0 },
    seasonTotals: { goals: 12, tackles: 24, disposalEffPct: 81.0 },
    statlyZScore: 2.8,
    statlyZBreakdown: [
      { category: 'goals', value: 1.5, zScore: 1.6 },
      { category: 'tackles', value: 3.0, zScore: -0.8 },
      { category: 'disposalEffPct', value: 81.0, zScore: 2.0 },
    ],
    statlyZMissingCategories: [],
    recentSeasons: [
      {
        season: 2026,
        club: 'Collingwood',
        gamesPlayed: 8,
        stats: { goals: 1.5, tackles: 3.0, disposalEffPct: 81.0 },
        seasonTotals: { goals: 12, tackles: 24, disposalEffPct: 81.0 },
        statlyZScore: 2.8,
        statlyZBreakdown: [
          { category: 'goals', value: 1.5, zScore: 1.6 },
          { category: 'tackles', value: 3.0, zScore: -0.8 },
          { category: 'disposalEffPct', value: 81.0, zScore: 2.0 },
        ],
        statlyZMissingCategories: [],
      },
      {
        season: 2025,
        club: 'Port Adelaide',
        gamesPlayed: 21,
        stats: { goals: 0.5, tackles: 3.2, disposalEffPct: 79.0 },
        seasonTotals: { goals: 11, tackles: 67, disposalEffPct: 79.0 },
        statlyZScore: 3.1,
        statlyZBreakdown: [
          { category: 'goals', value: 0.5, zScore: 0.4 },
          { category: 'tackles', value: 3.2, zScore: 0.9 },
          { category: 'disposalEffPct', value: 79.0, zScore: 1.8 },
        ],
        statlyZMissingCategories: [],
      },
    ],
  },
];

describe('projectPlayersForResearch', () => {
  it('projects any cached recent season instantaneously, computes YoY Z delta, and recalculates punted Statly Z', () => {
    const projected2025 = projectPlayersForResearch(samplePlayers, {
      statSeason: 2025,
      puntedCategories: ['tackles'],
    });
    const daicos2025 = projected2025.find((p) => p.id === 'daicos')!;
    const houston2025 = projected2025.find((p) => p.id === 'houston')!;

    expect(daicos2025.gamesPlayed).toBe(23);
    expect(daicos2025.statsSeason).toBe(2025);
    // 2025 without tackles: 0.8 + 1.0 = 1.8; 2024 without tackles: 0.5 + 1.0 = 1.5 -> YoY = +0.3
    expect(daicos2025.statlyZScore).toBe(1.8);
    expect(daicos2025.yoyZDelta).toBe(0.3);

    expect(houston2025.seasonClub).toBe('Port Adelaide');
    expect(houston2025.previousClubForTransfer).toBe('Port Adelaide');
  });

  it('detects club transfer from prior season even while viewing the current season', () => {
    const projected2026 = projectPlayersForResearch(samplePlayers, { statSeason: 2026 });
    const houston2026 = projected2026.find((p) => p.id === 'houston')!;
    expect(houston2026.previousClubForTransfer).toBe('Port Adelaide');
  });

  it('does not flag a two-year-old club move as a current-season club change', () => {
    const grundy: DraftPlayer = {
      id: 'grundy',
      name: 'Brodie Grundy',
      club: 'Sydney',
      position: 'RUC',
      isAvailable: true,
      gamesPlayed: 22,
      statsSeason: 2026,
      stats: { goals: 0.4, tackles: 4.1 },
      seasonTotals: { goals: 9, tackles: 90 },
      statlyZScore: 2.4,
      statlyZBreakdown: [],
      statlyZMissingCategories: [],
      recentSeasons: [
        {
          season: 2026,
          club: 'Sydney',
          gamesPlayed: 22,
          stats: { goals: 0.4, tackles: 4.1 },
          seasonTotals: { goals: 9, tackles: 90 },
          statlyZScore: 2.4,
          statlyZBreakdown: [],
          statlyZMissingCategories: [],
        },
        {
          season: 2025,
          club: 'Sydney',
          gamesPlayed: 23,
          stats: { goals: 0.3, tackles: 4.0 },
          seasonTotals: { goals: 7, tackles: 92 },
          statlyZScore: 2.1,
          statlyZBreakdown: [],
          statlyZMissingCategories: [],
        },
        {
          season: 2024,
          club: 'Melbourne',
          gamesPlayed: 17,
          stats: { goals: 0.5, tackles: 3.5 },
          seasonTotals: { goals: 8, tackles: 60 },
          statlyZScore: 1.5,
          statlyZBreakdown: [],
          statlyZMissingCategories: [],
        },
      ],
    };

    const [projected2026] = projectPlayersForResearch([grundy], { statSeason: 2026 });
    expect(projected2026.previousClubForTransfer).toBeUndefined();
    expect(filterResearchPlayers([projected2026], { movementFilter: 'CLUB_CHANGE' })).toHaveLength(
      0
    );

    const [projected2025] = projectPlayersForResearch([grundy], { statSeason: 2025 });
    expect(projected2025.previousClubForTransfer).toBe('Melbourne');
  });

  it('clears outer seasonClub on cached 0-GP projections and checks YoY baseline availability in isSeasonCachedLocally', () => {
    const afterHistoricalFetch: DraftPlayer = {
      id: 'injured-recruit',
      name: 'Sam Recruit',
      club: 'Geelong',
      seasonClub: 'Western Bulldogs', // outer field left from an earlier ?statSeason=2023 fetch
      position: 'MID',
      isAvailable: true,
      gamesPlayed: 18,
      statsSeason: 2023,
      stats: { goals: 0.5 },
      seasonTotals: { goals: 9 },
      recentSeasons: [
        {
          season: 2026,
          gamesPlayed: 0,
          stats: {},
          seasonTotals: {},
          statlyZScore: 0,
          statlyZBreakdown: [],
          statlyZMissingCategories: ['goals'],
        },
        {
          season: 2025,
          club: 'Geelong',
          gamesPlayed: 20,
          stats: { goals: 0.8 },
          seasonTotals: { goals: 16 },
          statlyZScore: 1.4,
          statlyZBreakdown: [],
          statlyZMissingCategories: [],
        },
        {
          season: 2023,
          club: 'Western Bulldogs',
          gamesPlayed: 18,
          stats: { goals: 0.5 },
          seasonTotals: { goals: 9 },
          statlyZScore: 0.7,
          statlyZBreakdown: [],
          statlyZMissingCategories: [],
        },
      ],
    };

    const [projected2026] = projectPlayersForResearch([afterHistoricalFetch], { statSeason: 2026 });
    expect(projected2026.seasonClub).toBeUndefined();
    expect(resolveTransferSourceClub(projected2026)).toBeNull();
    expect(filterResearchPlayers([projected2026], { movementFilter: 'CLUB_CHANGE' })).toHaveLength(
      0
    );

    // 2025 is in recentSeasons, but 2024 is missing while availableSeasons includes 2024
    expect(isSeasonCachedLocally([afterHistoricalFetch], 2025, [2026, 2025, 2024, 2023])).toBe(
      false
    );
    expect(isSeasonCachedLocally([afterHistoricalFetch], 2026, [2026, 2025, 2024, 2023])).toBe(
      true
    );

    // Unprojected API DraftPlayer with recentSeasons (before projectPlayersForResearch runs) still
    // resolves club transfers accurately in Watchlist and Queue rows.
    const unprojectedHouston = samplePlayers.find((p) => p.id === 'houston')!;
    expect(resolveTransferSourceClub(unprojectedHouston)).toBe('Port Adelaide');
  });
});

describe('filterResearchPlayers and sortDraftPlayers', () => {
  it('filters by DPP, position changes, club changes, min games, and shortlist status', () => {
    const projected = projectPlayersForResearch(samplePlayers, { statSeason: 2026 });

    expect(filterResearchPlayers(projected, { positionFilter: 'DPP' }).map((p) => p.id)).toEqual([
      'daicos',
    ]);
    expect(
      filterResearchPlayers(projected, { movementFilter: 'GAINED_DEF' }).map((p) => p.id)
    ).toEqual(['daicos']);
    expect(
      filterResearchPlayers(projected, { movementFilter: 'CLUB_CHANGE' }).map((p) => p.id)
    ).toEqual(['houston']);
    expect(filterResearchPlayers(projected, { minGames: 15 }).map((p) => p.id)).toEqual(['daicos']);
    expect(
      filterResearchPlayers(projected, { shortlistFilter: 'HEALTHY' }).map((p) => p.id)
    ).toEqual(['daicos']);
    expect(
      filterResearchPlayers(projected, {
        shortlistFilter: 'WATCHLIST',
        watchedIds: new Set(['houston']),
      }).map((p) => p.id)
    ).toEqual(['houston']);
  });

  it('supports sorting by season totals vs per-game averages, GP, YoY trend, and reversible sort direction', () => {
    const projected = projectPlayersForResearch(samplePlayers, { statSeason: 2026 });

    // Per-game goals: Houston 1.5 > Daicos 1.0
    expect(
      sortDraftPlayers(projected, 'category:goals', {}, { statBasis: 'perGame' }).map((p) => p.id)
    ).toEqual(['houston', 'daicos']);

    // Season total goals: Daicos 22 > Houston 12
    expect(
      sortDraftPlayers(projected, 'category:goals', {}, { statBasis: 'totals' }).map((p) => p.id)
    ).toEqual(['daicos', 'houston']);

    // Reversed per-game goals: Daicos 1.0 < Houston 1.5
    expect(
      sortDraftPlayers(
        projected,
        'category:goals',
        {},
        { statBasis: 'perGame', reverse: true }
      ).map((p) => p.id)
    ).toEqual(['daicos', 'houston']);

    // YoY Z delta in 2026: Daicos (+1.2) > Houston (-0.3)
    expect(sortDraftPlayers(projected, 'yoy').map((p) => p.id)).toEqual(['daicos', 'houston']);
    expect(sortDraftPlayers(projected, 'games').map((p) => p.id)).toEqual(['daicos', 'houston']);
  });

  it('labels relative research years clearly', () => {
    expect(formatSeasonOptionLabel(2026, 2026)).toBe('2026 (this year)');
    expect(formatSeasonOptionLabel(2025, 2026)).toBe('2025 (last year)');
    expect(formatSeasonOptionLabel(2024, 2026)).toBe('2024 (2 yrs ago)');
  });

  it('computes live positional VORP, ADP value delta, season TOG%, and bye filters across projected players', () => {
    const poolWithRucksAndByes: DraftPlayer[] = [
      {
        ...samplePlayers[0]!,
        adp: 3.5,
        byeRounds: [13],
        timeOnGroundPct: 88.2,
        recentSeasons: samplePlayers[0]!.recentSeasons?.map((entry) => ({
          ...entry,
          timeOnGroundPct: entry.season === 2025 ? 85.4 : 88.2,
        })),
      },
      {
        ...samplePlayers[1]!,
        adp: 24.0,
        byeRounds: [14],
        timeOnGroundPct: 81.0,
      },
      {
        id: 'gawn',
        name: 'Max Gawn',
        club: 'Melbourne',
        position: 'RUC',
        adp: 15.0,
        byeRounds: [14],
        timeOnGroundPct: 86.5,
        isAvailable: true,
        gamesPlayed: 21,
        statsSeason: 2026,
        stats: { goals: 0.6, tackles: 3.5, disposalEffPct: 72.0 },
        seasonTotals: { goals: 13, tackles: 74, disposalEffPct: 72.0 },
        statlyZScore: 3.4,
        statlyZBreakdown: [
          { category: 'goals', value: 0.6, zScore: 0.4 },
          { category: 'tackles', value: 3.5, zScore: 1.8 },
          { category: 'disposalEffPct', value: 72.0, zScore: 1.2 },
        ],
        statlyZMissingCategories: [],
      },
      {
        id: 'mid-rep',
        name: 'Solid Midfielder',
        club: 'Sydney',
        position: 'MID',
        adp: 18.0,
        byeRounds: [15],
        timeOnGroundPct: 83.0,
        isAvailable: true,
        gamesPlayed: 22,
        statsSeason: 2026,
        stats: { goals: 0.7, tackles: 4.0, disposalEffPct: 73.0 },
        seasonTotals: { goals: 15, tackles: 88, disposalEffPct: 73.0 },
        statlyZScore: 2.5,
        statlyZBreakdown: [
          { category: 'goals', value: 0.7, zScore: 0.6 },
          { category: 'tackles', value: 4.0, zScore: 1.0 },
          { category: 'disposalEffPct', value: 73.0, zScore: 0.9 },
        ],
        statlyZMissingCategories: [],
      },
      {
        id: 'backup-ruc',
        name: 'Backup Ruck',
        club: 'Hawthorn',
        position: 'RUC',
        adp: 60.0,
        byeRounds: [15],
        timeOnGroundPct: 74.0,
        isAvailable: true,
        gamesPlayed: 14,
        statsSeason: 2026,
        stats: { goals: 0.2, tackles: 2.0, disposalEffPct: 66.0 },
        seasonTotals: { goals: 3, tackles: 28, disposalEffPct: 66.0 },
        statlyZScore: -0.6,
        statlyZBreakdown: [
          { category: 'goals', value: 0.2, zScore: -0.4 },
          { category: 'tackles', value: 2.0, zScore: -0.1 },
          { category: 'disposalEffPct', value: 66.0, zScore: -0.1 },
        ],
        statlyZMissingCategories: [],
      },
    ];

    const projected = projectPlayersForResearch(poolWithRucksAndByes, {
      statSeason: 2026,
      vorpConfig: {
        teamCount: 1,
        positionLimits: { DEF: 1, MID: 1, RUC: 1, FWD: 1 },
      },
    });

    const gawn = projected.find((p) => p.id === 'gawn')!;
    const daicos = projected.find((p) => p.id === 'daicos')!;
    // Gawn (+3.4 Z) vs #2 RUC (-0.6 Z) -> +4.0 VORP at RUC, beating Daicos (+4.2 Z vs #2 MID +2.5 Z = +1.7 VORP)!
    expect(gawn.vorpScore).toBe(4);
    expect(gawn.vorpPosition).toBe('RUC');
    expect(daicos.vorpScore).toBe(1.7);
    expect(daicos.vorpPosition).toBe('MID');

    // Sorting by VORP puts Gawn ahead of Daicos, and sorting by ADP value delta puts Houston/Gawn steals ahead
    expect(sortDraftPlayers(projected, 'vorp')[0]?.id).toBe('gawn');
    expect(sortDraftPlayers(projected, 'adp')[0]?.id).toBe('daicos');
    expect(sortDraftPlayers(projected, 'tog')[0]?.id).toBe('daicos');
    expect(sortDraftPlayers(projected, 'adpDelta')[0]?.id).toBe('houston');

    // Avoiding R13 bye hides Daicos while keeping R14/R15 clubs
    expect(filterResearchPlayers(projected, { byeFilter: 'AVOID_R13' }).map((p) => p.id)).toEqual([
      'houston',
      'gawn',
      'mid-rep',
      'backup-ruc',
    ]);

    // Switching to cached 2025 updates Daicos's season timeOnGroundPct to 85.4
    const [daicos2025] = projectPlayersForResearch([poolWithRucksAndByes[0]!], {
      statSeason: 2025,
    });
    expect(daicos2025?.timeOnGroundPct).toBe(85.4);
  });
});
