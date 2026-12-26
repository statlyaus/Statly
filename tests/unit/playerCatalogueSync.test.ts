import { describe, expect, it } from 'vitest';

import type { FootywirePositionRow } from '@/server/players/footywirePositions';
import {
  createPlayerCatalogueSourceFingerprint,
  EXPECTED_AFL_CLUB_COUNT,
  planPlayerCatalogueOperations,
  PLAYER_CATALOGUE_SOURCE,
  proposePlayerCatalogueManifest,
  validateReviewedPlayerCatalogueManifest,
  type CatalogueExistingPlayer,
} from '@/server/players/playerCatalogueSync';

const ALL_18_CLUBS = [
  'Adelaide',
  'Brisbane Lions',
  'Carlton',
  'Collingwood',
  'Essendon',
  'Fremantle',
  'Geelong',
  'Gold Coast',
  'GWS',
  'Hawthorn',
  'Melbourne',
  'North Melbourne',
  'Port Adelaide',
  'Richmond',
  'St Kilda',
  'Sydney',
  'West Coast',
  'Western Bulldogs',
] as const;

function makeFullLeagueFeed(overrides: FootywirePositionRow[] = []): FootywirePositionRow[] {
  const baseline: FootywirePositionRow[] = ALL_18_CLUBS.map((team, index) => ({
    team,
    first_name: `Baseline${index}`,
    surname: 'Player',
    position_1: 'Midfield',
    position_2: null,
  }));
  return [...baseline, ...overrides];
}

describe('proposePlayerCatalogueManifest', () => {
  it('refuses a partial feed with fewer than 18 clubs unless allowPartialFeed is set', () => {
    const partialFeed: FootywirePositionRow[] = [
      {
        team: 'Carlton',
        first_name: 'Patrick',
        surname: 'Cripps',
        position_1: 'Midfield',
        position_2: null,
      },
    ];

    expect(() =>
      proposePlayerCatalogueManifest({
        rows: partialFeed,
        players: [],
      })
    ).toThrow(new RegExp(`expected all ${EXPECTED_AFL_CLUB_COUNT}`));

    const allowed = proposePlayerCatalogueManifest({
      rows: partialFeed,
      players: [],
      allowPartialFeed: true,
    });
    expect(allowed.summary.distinctClubs).toBe(1);
    expect(allowed.creates).toEqual([{ name: 'Patrick Cripps', club: 'Carlton', position: 'MID' }]);
  });

  it('proposes creates, club/position/reactivation updates, deactivations, and canonical club names', () => {
    const existingPlayers: CatalogueExistingPlayer[] = [
      {
        id: 'p-bont',
        name: 'Marcus Bontempelli',
        club: 'Western Bulldogs',
        position: 'MID',
        active: true,
      },
      { id: 'p-daicos', name: 'Nick Daicos', club: 'Collingwood', position: 'DEF', active: true },
      { id: 'p-traded', name: 'Dan Houston', club: 'Port Adelaide', position: 'DEF', active: true },
      { id: 'p-returned', name: 'Comeback Kid', club: 'Brisbane', position: 'FWD', active: false },
      { id: 'p-whe', name: 'Will H-Elliott', club: 'Collingwood', position: 'FWD', active: true },
      {
        id: 'p-delisted',
        name: 'Delisted Veteran',
        club: 'Carlton',
        position: 'RUC',
        active: true,
      },
      {
        id: 'p-already-inactive',
        name: 'Old Retiree',
        club: 'Sydney',
        position: 'DEF',
        active: false,
      },
    ];

    const feed = makeFullLeagueFeed([
      {
        team: 'Western Bulldogs',
        first_name: 'Marcus',
        surname: 'Bontempelli',
        position_1: 'Midfield',
        position_2: null,
      },
      {
        team: 'Collingwood',
        first_name: 'Nick',
        surname: 'Daicos',
        position_1: 'Midfield',
        position_2: 'Defender',
      },
      {
        team: 'Collingwood',
        first_name: 'Dan',
        surname: 'Houston',
        position_1: 'Defender',
        position_2: null,
      },
      {
        team: 'Brisbane Lions',
        first_name: 'Comeback',
        surname: 'Kid',
        position_1: 'Forward',
        position_2: null,
      },
      {
        team: 'Collingwood',
        first_name: 'Will',
        surname: 'Hoskin-Elliott',
        position_1: 'Forward',
        position_2: 'Midfield',
      },
      {
        team: 'Kangaroos',
        first_name: 'Fresh',
        surname: 'Draftee',
        position_1: 'Midfield',
        position_2: 'Forward',
      },
      {
        team: 'Carlton',
        first_name: 'Missing',
        surname: 'Position',
        position_1: null,
        position_2: null,
      },
    ]);

    const proposal = proposePlayerCatalogueManifest({ rows: feed, players: existingPlayers });

    expect(proposal.schemaVersion).toBe(1);
    expect(proposal.source).toBe(PLAYER_CATALOGUE_SOURCE);
    expect(proposal.reviewed).toBe(false);
    expect(proposal.sourceFingerprint).toBe(
      createPlayerCatalogueSourceFingerprint(existingPlayers)
    );
    expect(proposal.summary.distinctClubs).toBe(18);
    expect(proposal.summary.unchanged).toBe(1); // Marcus Bontempelli

    expect(proposal.creates).toContainEqual({
      name: 'Fresh Draftee',
      club: 'North Melbourne',
      position: 'MID/FWD',
    });

    expect(proposal.updates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          playerId: 'p-daicos',
          club: 'Collingwood',
          position: 'MID/DEF',
          active: true,
          changes: { position: { from: 'DEF', to: 'MID/DEF' } },
        }),
        expect.objectContaining({
          playerId: 'p-traded',
          club: 'Collingwood',
          position: 'DEF',
          active: true,
          changes: { club: { from: 'Port Adelaide', to: 'Collingwood' } },
        }),
        expect.objectContaining({
          playerId: 'p-returned',
          club: 'Brisbane',
          position: 'FWD',
          active: true,
          changes: { active: { from: false, to: true } },
        }),
        expect.objectContaining({
          playerId: 'p-whe',
          club: 'Collingwood',
          position: 'FWD/MID',
          active: true,
          changes: { position: { from: 'FWD', to: 'FWD/MID' } },
        }),
      ])
    );

    expect(proposal.deactivations).toEqual([
      { playerId: 'p-delisted', name: 'Delisted Veteran', club: 'Carlton', position: 'RUC' },
    ]);
    expect(proposal.skippedWithoutPosition).toEqual([
      { name: 'Missing Position', club: 'Carlton' },
    ]);
    expect(proposal.ambiguous).toEqual([]);
  });

  it('flags namesakes and duplicate feed rows as ambiguous without silently merging or deactivating', () => {
    const existingPlayers: CatalogueExistingPlayer[] = [
      // Duplicate existing players at same club
      { id: 'p-max-1', name: 'Max King', club: 'St Kilda', position: 'FWD', active: true },
      { id: 'p-max-2', name: 'Max King', club: 'St Kilda', position: 'FWD', active: true },
      // Cross-club namesake where club changed in feed
      { id: 'p-jk-old', name: 'Josh Kennedy', club: 'Hawthorn', position: 'MID', active: true },
      // Existing player for duplicate feed row
      { id: 'p-dup', name: 'Tom Lynch', club: 'Richmond', position: 'FWD', active: true },
    ];

    const proposal = proposePlayerCatalogueManifest({
      allowPartialFeed: true,
      players: existingPlayers,
      rows: [
        {
          team: 'St Kilda',
          first_name: 'Max',
          surname: 'King',
          position_1: 'Forward',
          position_2: null,
        },
        {
          team: 'Sydney',
          first_name: 'Josh',
          surname: 'Kennedy',
          position_1: 'Midfield',
          position_2: null,
        },
        {
          team: 'West Coast',
          first_name: 'Josh',
          surname: 'Kennedy',
          position_1: 'Forward',
          position_2: null,
        },
        {
          team: 'Richmond',
          first_name: 'Tom',
          surname: 'Lynch',
          position_1: 'Forward',
          position_2: null,
        },
        {
          team: 'Richmond',
          first_name: 'Tom',
          surname: 'Lynch',
          position_1: 'Forward',
          position_2: null,
        },
      ],
    });

    expect(proposal.creates).toEqual([]);
    expect(proposal.updates).toEqual([]);
    // None of the ambiguous candidate players should be proposed for deactivation
    expect(proposal.deactivations).toEqual([]);
    expect(proposal.ambiguous).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'Max King',
          club: 'St Kilda',
          reason: 'MULTIPLE_EXISTING_PLAYERS',
          candidatePlayerIds: ['p-max-1', 'p-max-2'],
        }),
        expect.objectContaining({
          name: 'Josh Kennedy',
          club: 'Sydney',
          reason: 'NAMESAKE_CLUB_MISMATCH',
          candidatePlayerIds: ['p-jk-old'],
        }),
        expect.objectContaining({
          name: 'Josh Kennedy',
          club: 'West Coast',
          reason: 'NAMESAKE_CLUB_MISMATCH',
          candidatePlayerIds: ['p-jk-old'],
        }),
        expect.objectContaining({
          name: 'Tom Lynch',
          club: 'Richmond',
          reason: 'DUPLICATE_IN_FEED',
          candidatePlayerIds: ['p-dup'],
        }),
      ])
    );
  });
});

describe('validateReviewedPlayerCatalogueManifest', () => {
  const validBase = {
    schemaVersion: 1,
    source: PLAYER_CATALOGUE_SOURCE,
    sourceFingerprint: 'a'.repeat(64),
    reviewed: true,
    reviewedBy: 'robert',
    reviewedAt: '2026-12-13T12:00:00.000Z',
    creates: [{ name: 'Fresh Draftee', club: 'Brisbane Lions', position: 'MID/FWD' }],
    updates: [{ playerId: 'p-1', club: 'Kangaroos', position: 'DEF', active: true }],
    deactivations: [{ playerId: 'p-2' }],
  };

  it('normalizes canonical clubs and positions for a valid reviewed manifest', () => {
    const validated = validateReviewedPlayerCatalogueManifest(validBase);
    expect(validated.creates).toEqual([
      { name: 'Fresh Draftee', club: 'Brisbane', position: 'MID/FWD' },
    ]);
    expect(validated.updates).toEqual([
      { playerId: 'p-1', club: 'North Melbourne', position: 'DEF', active: true },
    ]);
    expect(validated.deactivations).toEqual([{ playerId: 'p-2' }]);
  });

  it('rejects unreviewed manifests, bad timestamps, bad fingerprints, and invalid positions', () => {
    expect(() =>
      validateReviewedPlayerCatalogueManifest({ ...validBase, reviewed: false })
    ).toThrow(/must be reviewed/);
    expect(() =>
      validateReviewedPlayerCatalogueManifest({ ...validBase, reviewedBy: '   ' })
    ).toThrow(/reviewedBy/);
    expect(() =>
      validateReviewedPlayerCatalogueManifest({ ...validBase, reviewedAt: 'not-a-date' })
    ).toThrow(/reviewedAt/);
    expect(() =>
      validateReviewedPlayerCatalogueManifest({ ...validBase, sourceFingerprint: 'short' })
    ).toThrow(/SHA-256/);
    expect(() =>
      validateReviewedPlayerCatalogueManifest({
        ...validBase,
        creates: [{ name: 'Bad Pos', club: 'Carlton', position: 'GOALIE' }],
      })
    ).toThrow(/invalid position/);
  });
});

describe('planPlayerCatalogueOperations', () => {
  const existingPlayers: CatalogueExistingPlayer[] = [
    { id: 'p-1', name: 'Player One', club: 'Carlton', position: 'MID', active: true },
    { id: 'p-2', name: 'Player Two', club: 'Carlton', position: 'DEF', active: true },
    { id: 'p-3', name: 'Player Three', club: 'Carlton', position: 'FWD', active: true },
    { id: 'p-4', name: 'Player Four', club: 'Carlton', position: 'RUC', active: true },
  ];
  const fingerprint = createPlayerCatalogueSourceFingerprint(existingPlayers);

  it('blocks fingerprint drift, duplicate/colliding creates, missing players, and conflicting targets', () => {
    const manifest = validateReviewedPlayerCatalogueManifest({
      schemaVersion: 1,
      source: PLAYER_CATALOGUE_SOURCE,
      sourceFingerprint: 'b'.repeat(64),
      reviewed: true,
      reviewedBy: 'robert',
      reviewedAt: '2026-12-13T12:00:00.000Z',
      creates: [
        { name: 'Player One', club: 'Carlton', position: 'MID' },
        { name: 'Brand New', club: 'Sydney', position: 'FWD' },
        { name: 'Brand New', club: 'Sydney', position: 'FWD' },
      ],
      updates: [
        { playerId: 'p-1', club: 'Sydney', position: 'MID', active: true },
        { playerId: 'p-missing', club: 'Sydney', position: 'DEF', active: true },
      ],
      deactivations: [{ playerId: 'p-1' }, { playerId: 'p-ghost' }],
    });

    const plan = planPlayerCatalogueOperations({ manifest, existingPlayers });
    expect(plan.blockers).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/Player table changed/),
        expect.stringMatching(/already exists as player p-1/),
        expect.stringMatching(/Duplicate create entry for Brand New/),
        expect.stringMatching(/p-missing, which does not exist/),
        expect.stringMatching(/p-1 cannot appear in both updates and deactivations/),
        expect.stringMatching(/p-ghost, which does not exist/),
      ])
    );
  });

  it('blocks mass deactivation (>30% of active players) unless allowMassDeactivation is true', () => {
    const baseManifest = {
      schemaVersion: 1,
      source: PLAYER_CATALOGUE_SOURCE,
      sourceFingerprint: fingerprint,
      reviewed: true,
      reviewedBy: 'robert',
      reviewedAt: '2026-12-13T12:00:00.000Z',
      creates: [],
      updates: [],
      deactivations: [{ playerId: 'p-1' }, { playerId: 'p-2' }], // 2/4 = 50%
    };

    const blockedPlan = planPlayerCatalogueOperations({
      manifest: validateReviewedPlayerCatalogueManifest(baseManifest),
      existingPlayers,
    });
    expect(blockedPlan.blockers).toEqual([expect.stringMatching(/would deactivate 2 of 4/)]);

    const allowedPlan = planPlayerCatalogueOperations({
      manifest: validateReviewedPlayerCatalogueManifest({
        ...baseManifest,
        allowMassDeactivation: true,
      }),
      existingPlayers,
    });
    expect(allowedPlan.blockers).toEqual([]);
    expect(allowedPlan.deactivate).toHaveLength(2);
  });

  it('records previousPosition only when an update changes fantasy lineup eligibility', () => {
    const manifest = validateReviewedPlayerCatalogueManifest({
      schemaVersion: 1,
      source: PLAYER_CATALOGUE_SOURCE,
      sourceFingerprint: fingerprint,
      reviewed: true,
      reviewedBy: 'robert',
      reviewedAt: '2026-12-13T12:00:00.000Z',
      creates: [],
      updates: [
        // Gained DEF eligibility: records previousPosition
        { playerId: 'p-1', club: 'Carlton', position: 'DEF/MID', active: true },
        // Club transfer only (DEF -> DEF): does not overwrite previousPosition
        { playerId: 'p-2', club: 'Sydney', position: 'DEF', active: true },
      ],
      deactivations: [],
    });

    const plan = planPlayerCatalogueOperations({ manifest, existingPlayers });
    expect(plan.blockers).toEqual([]);
    expect(plan.update).toEqual([
      {
        playerId: 'p-1',
        name: 'Player One',
        club: 'Carlton',
        position: 'DEF/MID',
        previousPosition: 'MID',
        active: true,
      },
      {
        playerId: 'p-2',
        name: 'Player Two',
        club: 'Sydney',
        position: 'DEF',
        active: true,
      },
    ]);
  });
});
