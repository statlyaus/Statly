import { Pool } from 'pg';
import { afterAll, beforeAll, expect, it } from 'vitest';

import { createPgAflOutcomeSqlClient } from '@/server/aflTradeIntelligence/outcomes/pgOutcomeSqlClient';
import { PostgresAflTradePrivateReviewedEvidenceEvaluationAuthority } from '@/server/aflTradeIntelligence/valuation/postgresPrivateReviewedEvidenceEvaluationAuthority';
import { createAflTradePrivateReviewedEvidenceBundle } from '@/server/aflTradeIntelligence/valuation/privateReviewedEvidenceEvaluation';

import { runOutcomesPrismaTestCommand } from './outcomesPrismaTestCli';

const databaseUrl = process.env.AFL_OUTCOMES_TEST_DATABASE_URL;
if (!databaseUrl) throw new Error('A disposable AFL_OUTCOMES_TEST_DATABASE_URL is required.');
const schemaName = `private_reviewed_authority_${process.pid}_${Date.now()}`;
const admin = new Pool({ connectionString: databaseUrl, max: 2 });
const pool = new Pool({
  connectionString: databaseUrl,
  options: `-c search_path=${schemaName}`,
  max: 2,
});
const client = createPgAflOutcomeSqlClient(pool);
const valuationScopeKey = 'afl-men:2025-trades';

function artifact(character: string) {
  const contentSha256 = character.repeat(64);
  return {
    artifactId: `artifact:${contentSha256}`,
    contentSha256,
    storageUri: `artifact://sha256/${contentSha256}`,
    mediaType: 'application/json',
    byteLength: 128,
    createdAt: '2026-08-16T01:00:00.000Z',
  };
}

function unreviewedBundle(createdAt: string) {
  return createAflTradePrivateReviewedEvidenceBundle({
    evidenceScopeKey: 'afl-player-match-reviewed-2021-2026',
    reviewSets: [
      {
        reviewSetId: '1'.repeat(64),
        reviewSetDecisionId: 'review-set-decision:unretained',
        reviewerId: 'local-reviewer:fixture',
        candidateCount: 1,
        decisionCount: 3,
        reviewSetArtifact: artifact('b'),
      },
    ],
    sourceCaptures: [
      ...[2021, 2022, 2023, 2024, 2025].map((seasonYear) => ({
        provider: 'afl_tables',
        capabilityId: 'afl-tables-player-stats',
        seasonYear,
      })),
      { provider: 'afl_tables', capabilityId: 'afl-tables-results', seasonYear: 2026 },
      { provider: 'official_afl', capabilityId: 'official-afl-player-stats', seasonYear: 2026 },
    ].map((source, index) => ({
      ...source,
      captureId: `capture:unretained-${index}`,
      sourceArtifact: artifact(String(index + 1)),
    })),
    sourceRightsEvidenceRefs: [artifact('8'), artifact('9'), artifact('a')],
    createdAt,
  });
}

beforeAll(async () => {
  await admin.query(`CREATE SCHEMA "${schemaName}"`);
  const scoped = new URL(databaseUrl);
  scoped.searchParams.set('schema', schemaName);
  runOutcomesPrismaTestCommand(['migrate', 'deploy'], { databaseUrl: scoped.toString() });
}, 300_000);

afterAll(async () => {
  await pool.end();
  try {
    await admin.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
  } finally {
    await admin.end();
  }
});

// The first case stops in the evidence loader. The second hands the authority an unreviewed bundle, so
// only the database's own guard can refuse it.
it.each([
  ['without retained evidence', {}, 'review set is not current and complete'],
  [
    'for a bundle the database never reviewed',
    {
      loadCurrentEvidence: async (_transaction: unknown, createdAt: string) =>
        unreviewedBundle(createdAt),
    },
    'bundle failed exact current-set authentication',
  ],
])('records no evaluation authority %s', async (_label, dependencies, reason) => {
  const authority = new PostgresAflTradePrivateReviewedEvidenceEvaluationAuthority(
    client,
    dependencies
  );

  await expect(
    authority.recordDecision({
      status: 'authorized',
      valuationScopeKey,
      expectedCurrentDecisionId: null,
      reviewerId: 'local-reviewer:fixture',
      rationale: 'Attempt to authorize evidence nobody reviewed.',
    })
  ).rejects.toThrow(reason);
  await expect(authority.assessCurrent({ valuationScopeKey })).resolves.toEqual({
    state: 'not_authorized',
    decision: null,
  });
  const retained = await pool.query(
    `SELECT (SELECT count(*)::integer FROM outcome_private_reviewed_evidence_bundle) AS bundles,
            (SELECT count(*)::integer FROM outcome_private_reviewed_evaluation_decision) AS decisions,
            (SELECT count(*)::integer FROM outcome_private_reviewed_evaluation_head) AS heads`
  );
  expect(retained.rows).toEqual([{ bundles: 0, decisions: 0, heads: 0 }]);
});
