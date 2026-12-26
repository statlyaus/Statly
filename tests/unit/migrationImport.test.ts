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

  it('strips control characters and refuses a repeated or too-short name', () => {
    const ballers = { teamName: '  Bayside Ballers\u0000  ', placeholderCoach: '  Macca  ' };
    expect(sanitizeMigrationSlots([ballers])).toMatchObject({
      ok: true,
      value: [{ teamName: 'Bayside Ballers', placeholderCoach: 'Macca' }],
    });
    expect(sanitizeMigrationSlots([ballers, { teamName: 'bayside ballers' }])).toMatchObject({
      error: expect.stringContaining('Two teams are called'),
    });
    expect(sanitizeMigrationSlots([{ teamName: 'AB' }])).toMatchObject({
      error: expect.stringContaining('3 to 30 characters'),
    });
  });

  it('reads a ladder numbered without punctuation, and leaves a team that starts with a number alone', () => {
    expect(
      parseMigrationPaste('1 Bayside Ballers\n2 Bontempelli FC - Bazza\n3 Spoon Collectors').map(
        ({ teamName, prevFinishRank }) => ({ teamName, prevFinishRank })
      )
    ).toEqual([
      { teamName: 'Bayside Ballers', prevFinishRank: 1 },
      { teamName: 'Bontempelli FC', prevFinishRank: 2 },
      { teamName: 'Spoon Collectors', prevFinishRank: 3 },
    ]);
    expect(parseMigrationPaste('18 Greens\nBayside Ballers').map((row) => row.teamName)).toEqual([
      '18 Greens',
      'Bayside Ballers',
    ]);
  });

  it.each([
    [
      'spreadsheet rows without their header',
      '1\tFitzroy Press\tSam\t64\n2\tCarlton Draught\tTommo\t60',
    ],
    ['a coach after a comma', '1 Fitzroy Press, Sam\n2 Carlton Draught, Tommo'],
    ['punctuated ranks and a comma', '1. Fitzroy Press, Sam\n2. Carlton Draught, Tommo'],
    ['a spaced dash after the rank', '1 - Fitzroy Press (Sam)\n2 - Carlton Draught (Tommo)'],
    ['a spaced en dash', '1 – Fitzroy Press - Sam\n2 – Carlton Draught - Tommo'],
    [
      'non-breaking spaces from a web page',
      '1\u00a0Fitzroy Press - Sam\n2\u00a0Carlton Draught - Tommo',
    ],
  ])('keeps the rank out of the team name: %s', (_, paste) => {
    expect(parseMigrationPaste(paste)).toMatchObject([
      { teamName: 'Fitzroy Press', placeholderCoach: 'Sam', prevFinishRank: 1 },
      { teamName: 'Carlton Draught', placeholderCoach: 'Tommo', prevFinishRank: 2 },
    ]);
  });

  it('counts emoji as the database does, and never cuts one in half', () => {
    expect(sanitizeMigrationSlots([{ teamName: '🐐🐐' }])).toMatchObject({ ok: false });
    expect(sanitizeMigrationSlots([{ teamName: '🐐🐐🐐' }])).toMatchObject({ ok: true });

    const [row] = parseMigrationPaste(`${'a'.repeat(29)}🐐`);
    expect(row.teamName).toBe('a'.repeat(29));
  });

  const pitch = {
    leagueName: 'Bayside League',
    inviteUrl: 'https://fantasy.statly.com.au/leagues/join?code=ABCD1234',
    inviteCode: 'ABCD1234',
    presetName: 'Statly Standard',
    categoryCount: 9,
    scoringMode: 'H2H_MOST_CATEGORIES',
    unclaimedCount: 9,
  } as const;

  it('tells the group chat a moved league has teams waiting', () => {
    expect(buildGroupChatPitch(pitch)).toBe(
      [
        "We're moving Bayside League to Statly, where you win stat categories instead of adding up points.",
        'Win more of the 9 categories (Statly Standard) than your opponent to win the round.',
        '9 teams are waiting to be claimed. Pick yours: https://fantasy.statly.com.au/leagues/join?code=ABCD1234',
        'Invite code: ABCD1234',
      ].join('\n')
    );
  });

  it('describes the league it is sent for: its scoring, its category count, no teams to claim', () => {
    const text = buildGroupChatPitch({
      ...pitch,
      presetName: null,
      categoryCount: 6,
      scoringMode: 'H2H_EACH_CATEGORY',
      unclaimedCount: 0,
    });
    expect(text).toContain('Join Bayside League on Statly');
    expect(text).toContain('Each of the 6 categories you win counts on the ladder.');
    expect(text).not.toMatch(/moving|claimed|Statly Standard/);
  });
});
