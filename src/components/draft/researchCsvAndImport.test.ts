import { describe, expect, it } from 'vitest';

import type { DraftPlayer } from '@/types/draft';

import { buildResearchCsv, parseBulkRankingNames } from './researchCsvAndImport';

const pool: DraftPlayer[] = [
  {
    id: 'p-daicos',
    name: 'Nick Daicos',
    club: 'Collingwood',
    position: 'DEF/MID',
    previousPosition: 'MID',
    byeRounds: [13],
    adp: 1.8,
    rosteredPct: 100,
    gamesPlayed: 22,
    timeOnGroundPct: 87.4,
    statlyZScore: 4.5,
    stats: { goals: 1.0, tackles: 4.5, disposalEffPct: 76.2 },
    seasonTotals: { goals: 22, tackles: 99, disposalEffPct: 76.2 },
    isAvailable: true,
  },
  {
    id: 'p-gawn',
    name: 'Max Gawn',
    club: 'Melbourne',
    position: 'RUC',
    byeRounds: [14],
    adp: 9.2,
    gamesPlayed: 21,
    timeOnGroundPct: 85.1,
    injuryStatus: 'questionable',
    injuryDetail: 'Ankle',
    injuryReturn: 'Test',
    statlyZScore: 3.4,
    stats: { goals: 0.6, tackles: 3.8, disposalEffPct: 71.5 },
    seasonTotals: { goals: 13, tackles: 80, disposalEffPct: 71.5 },
    isAvailable: true,
  },
  {
    id: 'p-smith-1',
    name: 'Bailey Smith',
    club: 'Geelong',
    position: 'MID',
    isAvailable: true,
    gamesPlayed: 20,
    statlyZScore: -0.45,
    stats: { goals: 0.5, tackles: 4.0, disposalEffPct: 68.0 },
  },
  {
    id: 'p-smith-2',
    name: 'Isaac Smith',
    club: 'Geelong',
    position: 'MID',
    isAvailable: true,
    gamesPlayed: 15,
    statlyZScore: 0.2,
    stats: { goals: 0.4, tackles: 2.0, disposalEffPct: 74.0 },
  },
];

describe('buildResearchCsv', () => {
  it('exports league-scored stats, protects text cells against CSV formula injection, and keeps negative numbers numeric', () => {
    const csv = buildResearchCsv({
      players: [
        { ...pool[0]!, vorpScore: 2.1 },
        { ...pool[2]!, vorpScore: -1.15 },
      ],
      categories: ['goals', 'tackles', 'disposalEffPct'],
      statBasis: 'perGame',
      notesByPlayerId: new Map([['p-daicos', '[Tier 1] =CMD("calc")']]),
    });

    const lines = csv.split('\n');
    expect(lines[0]).toContain(
      'Player,Club,Position,Previous Position,Bye,ADP,% Owned,Injury,GP,TOG%,Statly Z,VORP,Tier,Notes,Goals,Tackles,Disposal Efficiency %'
    );
    // Text note starting with '=' is safely prefixed with a single quote
    expect(lines[1]).toContain('"\'=CMD(""calc"")"');
    // Negative Z-score and VORP stay plain numeric values (not prefixed with ')
    expect(lines[2]).toContain(',-0.45,-1.15,');
  });
});

describe('parseBulkRankingNames', () => {
  it('matches ranked pasted lists, strips prefixes/club suffixes, deduplicates, and reports ambiguous or unknown entries', () => {
    const raw = [
      '1. Nick Daicos (COL)',
      '2) Max Gawn - Melbourne',
      '3 - nick daicos',
      '4. Smith',
      '5. Not A Real Player',
    ].join('\n');

    const result = parseBulkRankingNames(raw, pool);

    expect(result.matched.map((p) => p.id)).toEqual(['p-daicos', 'p-gawn']);
    expect(result.duplicates).toEqual(['nick daicos']);
    expect(result.ambiguous).toEqual(['Smith']);
    expect(result.unmatched).toEqual(['Not A Real Player']);
  });

  it('takes back the CSV the player grid exports', () => {
    const csv = buildResearchCsv({
      players: [pool[1]!, pool[0]!],
      categories: ['goals'],
      statBasis: 'perGame',
      notesByPlayerId: new Map([['p-gawn', 'Ruck, first round "lock"']]),
    });

    expect(parseBulkRankingNames(csv, pool)).toEqual({
      matched: [pool[1], pool[0]],
      duplicates: [],
      ambiguous: [],
      unmatched: [],
    });
  });

  it('reads the player from each row of a spreadsheet, never its club', () => {
    const rows = [
      'Rank,Position,Name,Club',
      '1,RUC,"Max Gawn",Melbourne',
      '2,MID,Not A Real Player,Smith',
    ];

    const result = parseBulkRankingNames(rows.join('\n'), pool);
    expect(result.matched.map((p) => p.id)).toEqual(['p-gawn']);
    expect(result.ambiguous).toEqual([]);
    expect(result.unmatched).toHaveLength(1);

    const tabbed = parseBulkRankingNames('1\tNick Daicos\tCollingwood', pool);
    expect(tabbed.matched.map((p) => p.id)).toEqual(['p-daicos']);
    expect(tabbed.unmatched).toEqual([]);
  });

  it('splits names on commas when they share one line', () => {
    const result = parseBulkRankingNames('1. Nick Daicos, 2. Max Gawn, Nobody', pool);

    expect(result.matched.map((p) => p.id)).toEqual(['p-daicos', 'p-gawn']);
    expect(result.unmatched).toEqual(['Nobody']);
  });
});
