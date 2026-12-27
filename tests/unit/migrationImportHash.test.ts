// cspell:words Bazza Bontempelli Daicos Lachie Tommo
// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import {
  consumePendingMigrationImportHash,
  decodeMigrationImportHash,
  encodeMigrationImportHash,
  stashPendingMigrationImportHash,
} from '@/lib/leagues/migrationImportHash';

describe('migrationImportHash', () => {
  it('round-trips UTF-8 and emoji league payloads and normalizes ranks and badges', () => {
    const hash = encodeMigrationImportHash({
      leagueName: 'Bayside Ultimate Footy 🐐',
      teams: [
        { rank: 1, teamName: 'Daicos & Chill 🐐', coachName: 'Lachie' },
        { rank: 2, teamName: 'Bontempelli FC', coachName: 'Bazza' },
        { rank: 3, teamName: 'Spoon Collectors', coachName: 'Tommo' },
      ],
    });

    expect(hash.startsWith('#import=')).toBe(true);

    const decoded = decodeMigrationImportHash(hash);
    expect(decoded).toEqual({
      leagueName: 'Bayside Ultimate Footy 🐐',
      slots: [
        {
          teamName: 'Daicos & Chill 🐐',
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
          teamName: 'Spoon Collectors',
          placeholderCoach: 'Tommo',
          prevFinishRank: 3,
          legacyBadge: 'WOODEN_SPOON',
        },
      ],
    });
  });

  it('returns null on absent, malformed, empty, or oversized #import fragments without throwing', () => {
    expect(decodeMigrationImportHash('')).toBeNull();
    expect(decodeMigrationImportHash('#tab=teams')).toBeNull();
    expect(decodeMigrationImportHash('#import=%%%not-valid-base64%%%')).toBeNull();
    expect(
      decodeMigrationImportHash(encodeMigrationImportHash({ leagueName: 'Hi', teams: [] }))
    ).toBeNull();
    expect(decodeMigrationImportHash(`#import=${'a'.repeat(40_000)}`)).toBeNull();
  });

  it('stashes and consumes a pending #import hash once across auth redirects', () => {
    const hash = encodeMigrationImportHash({
      leagueName: 'Auth Redirect League',
      teams: [
        { rank: 1, teamName: 'Daicos & Chill', coachName: 'Lachie' },
        { rank: 2, teamName: 'Bontempelli FC', coachName: 'Bazza' },
      ],
    });

    stashPendingMigrationImportHash('#import=%%%invalid%%%');
    expect(consumePendingMigrationImportHash()).toBeNull();

    stashPendingMigrationImportHash(hash);
    expect(consumePendingMigrationImportHash()?.leagueName).toBe('Auth Redirect League');
    // Second call returns null because consuming clears sessionStorage
    expect(consumePendingMigrationImportHash()).toBeNull();
  });
});
