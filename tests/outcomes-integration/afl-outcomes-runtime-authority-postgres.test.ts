import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createAflTradeContentAddress } from '@/server/aflTradeIntelligence/artifacts/contentAddress';
import { createPostgresAflTradeGateDecisionLedgerRepository } from '@/server/aflTradeIntelligence/governance/postgresGateDecisionLedgerRepository';
import { recordApprovedAflTradeFitzRoySources } from '@/server/aflTradeIntelligence/governance/recordApprovedFitzRoySources';
import { createPgAflOutcomeSqlClient } from '@/server/aflTradeIntelligence/outcomes/pgOutcomeSqlClient';
import { retainTestGateEvidenceValues } from '../testUtils/testEvidenceStore';
import { runOutcomesPrismaTestCommand } from './outcomesPrismaTestCli';

const databaseUrl =
  process.env.AFL_OUTCOMES_TEST_DATABASE_URL ??
  (() => {
    throw new Error(
      'AFL_OUTCOMES_TEST_DATABASE_URL must identify an explicitly provisioned disposable PostgreSQL database.'
    );
  })();

const schemaName = `afl_outcomes_runtime_${process.pid}_${Date.now()}`;
const adminPool = new Pool({ connectionString: databaseUrl });
const outcomesPool = new Pool({
  connectionString: databaseUrl,
  options: `-c search_path=${schemaName}`,
});

function scopedDatabaseUrl(): string {
  const scoped = new URL(databaseUrl);
  scoped.searchParams.set('schema', schemaName);
  return scoped.toString();
}

/** Approval evidence the Gate records cite; each id is the SHA-256 of its stored canonical JSON. */
const gateEvidenceValue = (marker: string) => ({ runtimeAuthorityEvidence: marker });
const gateEvidence = (marker: string) =>
  createAflTradeContentAddress('artifact', gateEvidenceValue(marker));
const field = {
  sourceField: 'Player',
  normalizedField: 'player.displayName',
  uses: {
    archive_fact: 'allowed' as const,
    model_training: 'allowed' as const,
    derived_feature: 'allowed' as const,
    public_display: 'allowed' as const,
  },
  attributionRequired: true,
  notes: null,
};

const initialApproval = {
  policy: {
    fieldSets: {
      'afl-tables-player-stats': [field],
      'footywire-player-stats': [field],
      'fryzigg-player-stats': [field],
    },
    conditionEvidence: {
      'afl-tables-player-stats': {
        'full-season-custody': gateEvidence('e'),
        'zero-provenance-review': gateEvidence('f'),
      },
      'footywire-player-stats': {
        'full-season-custody': gateEvidence('1'),
        'html-schema-fingerprint': gateEvidence('2'),
      },
      'fryzigg-player-stats': {
        'complete-rds-custody': gateEvidence('3'),
        'reconciliation-promotion-review': gateEvidence('4'),
      },
    },
    evidence: {
      terms: gateEvidence('a'),
      authority: gateEvidence('b'),
      rateLimit: gateEvidence('c'),
    },
    termsEffectiveAt: '2026-08-08T00:00:00.000Z',
    termsExpireAt: '2027-08-08T00:00:00.000Z',
    proposedAt: '2026-08-08T00:01:00.000Z',
    proposedBy: 'statly-data-governance-owner',
  },
  gate: {
    environment: 'non_production' as const,
    decidedAt: '2026-08-08T00:02:00.000Z',
    effectiveAt: '2026-08-08T00:02:00.000Z',
    revalidateAt: '2027-08-08T00:00:00.000Z',
    accountableOwner: 'statly-data-governance-owner',
    reviewer: {
      id: 'independent-source-reviewer',
      role: 'source-governance-reviewer',
      evidenceId: gateEvidence('d'),
    },
    authorityEvidenceId: gateEvidence('b'),
    rateLimitEvidenceId: gateEvidence('c'),
  },
};

beforeAll(async () => {
  await adminPool.query(`CREATE SCHEMA ${schemaName}`);
  runOutcomesPrismaTestCommand(['migrate', 'deploy'], {
    databaseUrl: scopedDatabaseUrl(),
  });
});

afterAll(async () => {
  await outcomesPool.end();
  await adminPool.query(`DROP SCHEMA IF EXISTS ${schemaName} CASCADE`);
  await adminPool.end();
});

describe('PostgreSQL AFL trade runtime authority', () => {
  it('atomically appends, resolves, and rolls back multi-provider Gate batches', async () => {
    const repository = createPostgresAflTradeGateDecisionLedgerRepository(
      createPgAflOutcomeSqlClient(outcomesPool)
    );
    // A non-production Gate record cites only retained evidence (migration 0253).
    await retainTestGateEvidenceValues(
      outcomesPool,
      ['e', 'f', '1', '2', '3', '4', 'a', 'b', 'c', 'd'].map(gateEvidenceValue)
    );
    const initial = await recordApprovedAflTradeFitzRoySources(repository, initialApproval);

    expect(initial.revision).toBe(3);
    expect(initial.records).toHaveLength(3);
    const footywire = initial.records.find(
      ({ sourceRights }) => sourceRights.content.provider === 'footywire'
    );
    expect(footywire).toBeDefined();
    const resolved = await repository.resolveAuthorization(
      footywire!.sourceRights.rightsArtifactId
    );
    expect(resolved.sourceRights).toEqual(footywire!.sourceRights);
    expect(resolved.ledger.decisions).toHaveLength(3);

    await outcomesPool.query(`
      CREATE FUNCTION fail_footywire_gate_renewal() RETURNS trigger
      LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.decision_key = 'footywire-player-stats-non_production' AND NEW.version = 2 THEN
          RAISE EXCEPTION 'injected mid-batch renewal failure';
        END IF;
        RETURN NEW;
      END;
      $$;
      CREATE TRIGGER fail_footywire_gate_renewal_insert
        BEFORE INSERT ON outcome_gate_decision
        FOR EACH ROW EXECUTE FUNCTION fail_footywire_gate_renewal();
    `);
    const renewal = {
      policy: {
        ...initialApproval.policy,
        termsEffectiveAt: '2027-08-08T00:00:00.000Z',
        termsExpireAt: '2028-08-08T00:00:00.000Z',
        proposedAt: '2027-08-08T00:01:00.000Z',
      },
      gate: {
        ...initialApproval.gate,
        decidedAt: '2027-08-08T00:02:00.000Z',
        effectiveAt: '2027-08-08T00:02:00.000Z',
        revalidateAt: '2028-08-08T00:00:00.000Z',
      },
    };
    await expect(recordApprovedAflTradeFitzRoySources(repository, renewal)).rejects.toThrow();

    const afterFailure = await repository.load();
    expect(afterFailure.revision).toBe(3);
    expect(afterFailure.ledger.decisions).toHaveLength(3);
    expect(
      await outcomesPool.query(
        'SELECT count(*)::INTEGER AS count FROM outcome_source_rights_proposal'
      )
    ).toMatchObject({ rows: [{ count: 3 }] });
  });

  it('rejects a Gate-head revision jump without matching immutable decisions', async () => {
    const connection = await outcomesPool.connect();
    try {
      await connection.query('BEGIN');
      await connection.query(
        `UPDATE outcome_gate_ledger_head SET revision = revision + 1, updated_at = CURRENT_TIMESTAMP WHERE singleton_id = 1`
      );
      await expect(connection.query('COMMIT')).rejects.toThrow(
        'Gate ledger head revision must equal its immutable decision count'
      );
    } finally {
      await connection.query('ROLLBACK').catch(() => undefined);
      connection.release();
    }
  });
});
