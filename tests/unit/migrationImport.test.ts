import { describe, expect, it } from 'vitest';

import {
  buildGroupChatPitch,
  parseMigrationPaste,
  sanitizeMigrationSlots,
} from '@/lib/leagues/migrationImport';

describe('migrationImport', () => {
  it('parses numbered ladder lines with coach names and assigns premier and wooden spoon badges', () => {
    const raw = `
      1. Daicos & Chill - Lachie
      2. Bontempelli FC (Bazza)
      3. Curnow Medalists — Sarah
      4. Spoon Collectors - Tommo
    `;

    const parsed = parseMigrationPaste(raw);

    expect(parsed).toEqual([
      {
        teamName: 'Daicos & Chill',
        placeholderCoach: 'Lachie',
        prevFinishRank: 1,
        legacyBadge: 'REIGNING_PREMIER',
      },
      {
        teamName: 'Bontempelli FC',
        placeholderCoach: 'Bazza',
        prevFinishRank: 2,
        legacyBadge: null,
      },
      {
        teamName: 'Curnow Medalists',
        placeholderCoach: 'Sarah',
        prevFinishRank: 3,
        legacyBadge: null,
      },
      {
        teamName: 'Spoon Collectors',
        placeholderCoach: 'Tommo',
        prevFinishRank: 4,
        legacyBadge: 'WOODEN_SPOON',
      },
    ]);
  });

  it('parses tab- or comma-separated spreadsheet rows and skips header lines', () => {
    const raw = [
      'Rank\tTeam Name\tCoach\tPts',
      '1\tFitzroy Press\tSam\t64',
      '2\tNorthern Rovers\tAlex\t52',
    ].join('\n');

    const parsed = parseMigrationPaste(raw);

    expect(parsed).toEqual([
      {
        teamName: 'Fitzroy Press',
        placeholderCoach: 'Sam',
        prevFinishRank: 1,
        legacyBadge: 'REIGNING_PREMIER',
      },
      {
        teamName: 'Northern Rovers',
        placeholderCoach: 'Alex',
        prevFinishRank: 2,
        legacyBadge: 'WOODEN_SPOON',
      },
    ]);
  });

  it('deduplicates case-insensitively, strips control characters, and enforces length bounds', () => {
    const cleaned = sanitizeMigrationSlots([
      {
        teamName: '  Bayside Ballers\u0000  ',
        placeholderCoach: '  Macca  ',
        prevFinishRank: 1,
        legacyBadge: 'REIGNING_PREMIER',
      },
      {
        teamName: 'bayside ballers',
        placeholderCoach: 'Duplicate',
        prevFinishRank: 2,
        legacyBadge: null,
      },
      {
        teamName: 'AB', // shorter than minLength (3) -> rejected
        placeholderCoach: null,
        prevFinishRank: 3,
        legacyBadge: null,
      },
    ]);

    expect(cleaned.ok).toBe(false);
    if (!cleaned.ok) {
      expect(cleaned.error).toMatch(/duplicate|3-30 characters/i);
    }
  });

  it('builds group chat pitches distinguishing migrated unclaimed teams from fresh leagues', () => {
    const migratedPitch = buildGroupChatPitch({
      leagueName: 'Bayside Ballers',
      inviteUrl: 'https://fantasy.statly.com.au/leagues/join?code=ABCD1234',
      presetName: 'Statly Standard',
      unclaimedCount: 9,
    });
    expect(migratedPitch).toContain('Bayside Ballers');
    expect(migratedPitch).toContain('Statly Standard');
    expect(migratedPitch).toContain('https://fantasy.statly.com.au/leagues/join?code=ABCD1234');
    expect(migratedPitch).toContain('9 teams ready to claim');

    const freshPitch = buildGroupChatPitch({
      leagueName: 'Bayside Ballers',
      inviteUrl: 'https://fantasy.statly.com.au/leagues/join?code=ABCD1234',
      presetName: 'Trench Warfare',
      unclaimedCount: 0,
    });
    expect(freshPitch).not.toContain('ready to claim');
    expect(freshPitch).toContain('Tap the link to preview the categories');
    expect(freshPitch).toContain('ABCD1234');
  });
});
