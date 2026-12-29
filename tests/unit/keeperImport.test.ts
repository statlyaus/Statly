// cspell:words Bazza Boak Goey Hagan Jaeger Jamarra Meara Omeara Obrien Reilly Ugle Bontempeli Bontempelli Curnow Daicos Errol Gawn Gulden Heeney Hinge Lachie Lachlan Merrett MaxKing Neale NickDaicos Petracca Rayner Rowell STKilda Xerri Zachary
import { describe, expect, it } from 'vitest';

import {
  parseKeeperRosterPaste,
  resolveKeeperPlayerEntry,
  summarizeTeamCategoryFit,
  type KeeperImportPlayerPoolItem,
  type KeeperImportTeamTarget,
} from '@/lib/leagues/keeperImport';
import { REAL_DATA_NINE_CATEGORY_PRESET } from '@/types/fantasyCategories';

const TEAMS: KeeperImportTeamTarget[] = [
  { memberId: 'm1', teamName: 'Daicos & Chill' },
  { memberId: 'm2', teamName: 'Bontempelli FC' },
];

const PLAYERS: KeeperImportPlayerPoolItem[] = [
  {
    id: 'p-nick-daicos',
    name: 'Nick Daicos',
    club: 'Collingwood',
    position: 'DEF/MID',
    active: true,
    categoryZScores: {
      metresGained: 1.9,
      scoreInvolvements: 1.4,
      disposalEffPct: 0.9,
      contestedMarks: -0.8,
      goals: -0.2,
    },
  },
  {
    id: 'p-josh-daicos',
    name: 'Josh Daicos',
    club: 'Collingwood',
    position: 'MID',
    active: true,
  },
  {
    id: 'p-bont',
    name: 'Marcus Bontempelli',
    club: 'Western Bulldogs',
    position: 'MID',
    active: true,
    categoryZScores: {
      clearances: 1.6,
      contestedPossessions: 1.5,
      tackles: 1.3,
      scoreInvolvements: 1.7,
      disposalEffPct: -0.4,
    },
  },
  {
    id: 'p-sam-taylor',
    name: 'Sam Taylor',
    club: 'GWS',
    position: 'DEF',
    active: true,
    categoryZScores: {
      intercepts: 2.2,
      contestedMarks: 1.8,
      disposalEffPct: 1.1,
      goals: -1.1,
      clearances: -1.2,
    },
  },
  {
    id: 'p-max-king',
    name: 'Max King',
    club: 'St Kilda',
    position: 'FWD',
    active: true,
  },
  {
    id: 'p-ben-king',
    name: 'Ben King',
    club: 'Gold Coast',
    position: 'FWD',
    active: true,
  },
  {
    id: 'p-boak-retired',
    name: 'Travis Boak',
    club: 'Port Adelaide',
    position: 'MID',
    active: false,
  },
];

describe('parseKeeperRosterPaste', () => {
  it('parses CSV/TSV spreadsheet rows with initial + club disambiguation and skips headers', () => {
    const raw = [
      'Team,Player,Club,Position',
      'Daicos & Chill,N. Daicos,COLL,MID',
      'Daicos & Chill,King,STK,FWD',
      'Bontempelli FC,Bontempelli,WBD,MID',
    ].join('\n');

    const result = parseKeeperRosterPaste(raw, TEAMS, PLAYERS);

    expect(result.unmatchedTeamNames).toEqual([]);
    expect(result.unclaimedTeamsMatched).toEqual([]);

    const team1 = result.teams.find((t) => t.memberId === 'm1');
    expect(team1?.entries.map((e) => ({ status: e.status, id: e.player?.id }))).toEqual([
      { status: 'matched', id: 'p-nick-daicos' },
      { status: 'matched', id: 'p-max-king' },
    ]);

    const team2 = result.teams.find((t) => t.memberId === 'm2');
    expect(team2?.entries.map((e) => ({ status: e.status, id: e.player?.id }))).toEqual([
      { status: 'matched', id: 'p-bont' },
    ]);
  });

  it('parses team heading blocks and inline colon lists while marking ambiguous, retired, and cross-team duplicate players', () => {
    const raw = [
      'Daicos & Chill: Sam Taylor, King, Travis Boak',
      '',
      'Bontempelli FC:',
      '1. Sam Taylor (GWS)',
      '2. Unknown Rookie',
      '',
      'Spoon Collectors: Nick Daicos',
    ].join('\n');

    const result = parseKeeperRosterPaste(raw, TEAMS, PLAYERS, {
      unclaimedSlotNames: ['Spoon Collectors'],
    });

    expect(result.unclaimedTeamsMatched).toEqual(['Spoon Collectors']);

    const team1 = result.teams.find((t) => t.memberId === 'm1')!;
    expect(team1.entries[0]).toMatchObject({
      status: 'matched',
      player: { id: 'p-sam-taylor' },
      duplicateAcrossTeams: true,
    });
    expect(team1.entries[1]).toMatchObject({
      status: 'ambiguous',
      player: null,
    });
    expect(team1.entries[1]?.candidates.map((c) => c.id)).toEqual(['p-max-king', 'p-ben-king']);
    expect(team1.entries[2]).toMatchObject({
      status: 'inactive',
      player: { id: 'p-boak-retired' },
    });

    const team2 = result.teams.find((t) => t.memberId === 'm2')!;
    expect(team2.entries[0]).toMatchObject({
      status: 'matched',
      player: { id: 'p-sam-taylor' },
      duplicateAcrossTeams: true,
    });
    expect(team2.entries[1]).toMatchObject({
      status: 'unmatched',
      player: null,
    });
  });

  it('supports pasting single-team TSV/CSV rows with club hints and isolates misspelled team headings', () => {
    const singleTsv = '1.\tKing\tSTK\tFWD\nNick Daicos - COLL - MID\nKing, GC, FWD';
    const singleResult = parseKeeperRosterPaste(singleTsv, TEAMS, PLAYERS, {
      defaultMemberId: 'm1',
    });
    const team1 = singleResult.teams.find((t) => t.memberId === 'm1')!;
    expect(team1.entries.map((e) => e.player?.id)).toEqual([
      'p-max-king',
      'p-nick-daicos',
      'p-ben-king',
    ]);
    expect(singleResult.unmatchedTeamNames).toEqual([]);

    // Misspelled team heading in multi-team mode must not bleed players onto the previous team
    const misspelled = [
      'Daicos & Chill: Sam Taylor',
      'Bontempeli FC Typo:',
      'Marcus Bontempelli',
    ].join('\n');
    const multiResult = parseKeeperRosterPaste(misspelled, TEAMS, PLAYERS);
    expect(multiResult.unmatchedTeamNames).toEqual(['Bontempeli FC Typo']);
    expect(
      multiResult.teams.find((t) => t.memberId === 'm1')?.entries.map((e) => e.player?.id)
    ).toEqual(['p-sam-taylor']);

    // Misspelled team column in tabular CSV/TSV must report unmatchedTeamNames rather than bleed into row 1
    const csvTypo = [
      'Daicos & Chill,Sam Taylor,GWS,DEF',
      'Bontempeli FC,Marcus Bontempelli,WBD,MID',
    ].join('\n');
    const csvResult = parseKeeperRosterPaste(csvTypo, TEAMS, PLAYERS);
    expect(csvResult.unmatchedTeamNames).toEqual(['Bontempeli FC']);
    expect(
      csvResult.teams.find((t) => t.memberId === 'm1')?.entries.map((e) => e.player?.id)
    ).toEqual(['p-sam-taylor']);
  });

  it('supports pasting a plain player list straight into a selected defaultMemberId', () => {
    const raw = '1. Nick Daicos\n2. Sam Taylor (DEF)';
    const result = parseKeeperRosterPaste(raw, TEAMS, PLAYERS, {
      defaultMemberId: 'm1',
    });

    const team1 = result.teams.find((t) => t.memberId === 'm1')!;
    expect(team1.entries.map((e) => e.player?.id)).toEqual(['p-nick-daicos', 'p-sam-taylor']);
  });

  it('keeps activeTeam across plural positional, bench, flex, and slot headings in multi-team pastes', () => {
    const raw = [
      'Daicos & Chill:',
      'Defenders: Sam Taylor',
      'Mids: Nick Daicos',
      'Forwards: Max King (STK)',
      'Bench:',
      'D1: Josh Daicos',
      'Emergencies:',
      '',
      'Bontempelli FC:',
      'Backs',
      'Interchange:',
      'Flex:',
      'M1: Marcus Bontempelli',
      'Rucks:',
      'F6:',
    ].join('\n');

    const result = parseKeeperRosterPaste(raw, TEAMS, PLAYERS);

    expect(result.unmatchedTeamNames).toEqual([]);
    expect(result.teams.find((t) => t.memberId === 'm1')?.entries.map((e) => e.player?.id)).toEqual(
      ['p-sam-taylor', 'p-nick-daicos', 'p-max-king', 'p-josh-daicos']
    );
    expect(result.teams.find((t) => t.memberId === 'm2')?.entries.map((e) => e.player?.id)).toEqual(
      ['p-bont']
    );
  });

  it('parses combined club/position annotations and Last, First player names across plain, TSV, and CSV pastes', () => {
    const raw = [
      'Daicos & Chill:',
      'Nick Daicos (COL - DEF/MID)',
      'Max King (STK, FWD)',
      'Sam Taylor (GWS DEF)',
      'Bontempelli FC:',
      '1. Bontempelli, Marcus (Western Bulldogs MID)',
      'Daicos & Chill,"Daicos, Josh",COL,MID',
      'Bontempelli FC\tKing, Ben (GC - FWD)',
    ].join('\n');

    const result = parseKeeperRosterPaste(raw, TEAMS, PLAYERS);

    expect(result.unmatchedTeamNames).toEqual([]);
    expect(result.teams.find((t) => t.memberId === 'm1')?.entries.map((e) => e.player?.id)).toEqual(
      ['p-nick-daicos', 'p-max-king', 'p-sam-taylor', 'p-josh-daicos']
    );
    expect(result.teams.find((t) => t.memberId === 'm2')?.entries.map((e) => e.player?.id)).toEqual(
      ['p-bont', 'p-ben-king']
    );
  });

  it('matches common AFL shortened given-name aliases against formal database names and vice versa', () => {
    const aliasPool: KeeperImportPlayerPoolItem[] = [
      { id: 'p-neale', name: 'Lachlan Neale', club: 'Brisbane', position: 'MID', active: true },
      { id: 'p-rowell', name: 'Matthew Rowell', club: 'Gold Coast', position: 'MID', active: true },
      { id: 'p-hinge', name: 'Mitchell Hinge', club: 'Adelaide', position: 'DEF', active: true },
      { id: 'p-stewart', name: 'Thomas Stewart', club: 'Geelong', position: 'DEF', active: true },
      { id: 'p-wines', name: 'Oliver Wines', club: 'Port Adelaide', position: 'MID', active: true },
      { id: 'p-rayner', name: 'Cameron Rayner', club: 'Brisbane', position: 'FWD', active: true },
      { id: 'p-kelly', name: 'Joshua Kelly', club: 'GWS', position: 'MID', active: true },
      { id: 'p-merrett', name: 'Zachary Merrett', club: 'Essendon', position: 'MID', active: true },
      { id: 'p-newman', name: 'Nicholas Newman', club: 'Carlton', position: 'DEF', active: true },
    ];

    const raw = [
      'Daicos & Chill:',
      'Lachie Neale',
      'Matt Rowell',
      'Mitch Hinge',
      'Tom Stewart',
      'Ollie Wines',
      'Bontempelli FC:',
      'Cam Rayner',
      'Josh Kelly',
      'Zac Merrett',
      'Zach Merrett',
      'Nic Newman',
      'Nick Newman',
    ].join('\n');

    const result = parseKeeperRosterPaste(raw, TEAMS, aliasPool);

    expect(result.unmatchedTeamNames).toEqual([]);
    expect(result.teams.find((t) => t.memberId === 'm1')?.entries.map((e) => e.player?.id)).toEqual(
      ['p-neale', 'p-rowell', 'p-hinge', 'p-stewart', 'p-wines']
    );
    // Deduped within Bontempelli FC after both Zac/Zach and Nic/Nick resolve to the same player IDs
    expect(result.teams.find((t) => t.memberId === 'm2')?.entries.map((e) => e.player?.id)).toEqual(
      ['p-rayner', 'p-kelly', 'p-merrett', 'p-newman']
    );
  });
});

describe('resolveKeeperPlayerEntry', () => {
  const player = (
    id: string,
    name: string,
    club: string,
    active = true
  ): KeeperImportPlayerPoolItem => ({ id, name, club, position: 'MID', active });

  const POOL: KeeperImportPlayerPoolItem[] = [
    player('petracca', 'Christian Petracca', 'Gold Coast'),
    player('neale', 'Lachlan Neale', 'Brisbane'),
    player('de-goey', 'Jordan De Goey', 'Collingwood'),
    player('omeara', "Jaeger O'Meara", 'Fremantle'),
    player('ugle-hagan', 'Jamarra Ugle-Hagan', 'Gold Coast'),
    player('reilly-obrien', "Reilly O'Brien", 'Adelaide'),
    player('oscar-obrien', "Oscar O'Brien", 'Carlton'),
    player('max-king', 'Max King', 'St Kilda'),
    player('ben-king', 'Ben King', 'Gold Coast'),
    player('boak', 'Travis Boak', 'Port Adelaide', false),
  ];

  const summary = (text: string, club?: string) => {
    const entry = resolveKeeperPlayerEntry(text, POOL, club);
    return {
      status: entry.status,
      player: entry.player?.id ?? null,
      candidates: entry.candidates.map((candidate) => candidate.id),
    };
  };

  it('matches a full name or given-name alias when the player has changed clubs', () => {
    const matched = { status: 'matched', player: 'petracca', candidates: [] };
    expect(summary('Christian Petracca (MEL)')).toEqual(matched);
    expect(summary('Christian Petracca', 'MEL')).toEqual(matched);
    expect(summary('Lachie Neale (MEL)')).toEqual({
      status: 'matched',
      player: 'neale',
      candidates: [],
    });
  });

  it('asks the commissioner when only an initial or surname matches at another club', () => {
    const ask = { status: 'ambiguous', player: null, candidates: ['petracca'] };
    expect(summary('C. Petracca (MEL)')).toEqual(ask);
    expect(summary('Petracca (MEL)')).toEqual(ask);
    expect(summary('King (MEL)')).toEqual({
      status: 'ambiguous',
      player: null,
      candidates: ['max-king', 'ben-king'],
    });
  });

  it('still lets the club pick between players who share a surname', () => {
    expect(summary('King (STK)')).toEqual({
      status: 'matched',
      player: 'max-king',
      candidates: [],
    });
  });

  it('does not guess a retired player from a surname at another club', () => {
    expect(summary('Boak (MEL)').status).toBe('unmatched');
    expect(summary('Travis Boak (MEL)')).toMatchObject({ status: 'inactive', player: 'boak' });
  });

  it.each([
    ['De Goey', 'de-goey'],
    ["O'Meara", 'omeara'],
    ['Ugle-Hagan', 'ugle-hagan'],
  ])('matches the surname %s on its own', (text, id) => {
    expect(summary(text)).toEqual({ status: 'matched', player: id, candidates: [] });
  });

  it("does not read the O in O'Brien as a first initial", () => {
    expect(summary("O'Brien")).toEqual({
      status: 'ambiguous',
      player: null,
      candidates: ['reilly-obrien', 'oscar-obrien'],
    });
  });
});

describe('resolveKeeperPlayerEntry with a middle initial in the pool', () => {
  const player = (id: string, name: string, club: string): KeeperImportPlayerPoolItem => ({
    id,
    name,
    club,
    position: 'RUC',
    active: true,
  });
  const POOL = [
    player('bailey-j', 'Bailey J. Williams', 'West Coast'),
    player('jack', 'Jack Williams', 'West Coast'),
    player('bailey', 'Bailey Williams', 'Western Bulldogs'),
  ];

  it.each([
    ['J. Williams (WCE)', ['bailey-j', 'jack']],
    ['J Williams', ['bailey-j', 'jack']],
    // The club has a player of that name, so the namesake elsewhere is only a possibility.
    ['Bailey Williams (WCE)', ['bailey-j', 'bailey']],
  ])('asks which player %s means', (text, ids) => {
    const entry = resolveKeeperPlayerEntry(text, POOL);
    expect(entry.status).toBe('ambiguous');
    expect(entry.player).toBeNull();
    expect(entry.candidates.map((candidate) => candidate.id).sort()).toEqual([...ids].sort());
  });

  it('still matches a full name that only one player has', () => {
    expect(resolveKeeperPlayerEntry('Bailey Williams (WBD)', POOL).player?.id).toBe('bailey');
    expect(resolveKeeperPlayerEntry('Bailey Williams', POOL).player?.id).toBe('bailey');
  });
});

describe('summarizeTeamCategoryFit', () => {
  it('identifies a migrated squad’s top strongest and weakest 9-cat categories', () => {
    const summary = summarizeTeamCategoryFit(
      [PLAYERS[0]!, PLAYERS[3]!],
      REAL_DATA_NINE_CATEGORY_PRESET
    );

    expect(summary.strongest.map((item) => item.key)).toEqual(['intercepts', 'metresGained']);
    expect(summary.weakest.map((item) => item.key)).toEqual(['clearances', 'goals']);
  });
});
