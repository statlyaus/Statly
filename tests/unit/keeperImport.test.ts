// cspell:words Bazza Boak Bontempeli Bontempelli Curnow Daicos Errol Gawn Gulden Heeney Lachie MaxKing NickDaicos Petracca STKilda Xerri
import { describe, expect, it } from 'vitest';

import {
  parseKeeperRosterPaste,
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
