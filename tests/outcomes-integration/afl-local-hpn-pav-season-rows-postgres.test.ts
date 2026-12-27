import { expect, it } from 'vitest';
import { createLocalAflTradeFitzRoyFactualRehearsalFixture } from '@/server/aflTradeIntelligence/development/localFitzRoyFactualRehearsalFixture';
import { loadLocalHpnPavSeasonRows } from '@/server/aflTradeIntelligence/development/localHpnPavSeasonRows';
import { createPgAflOutcomeSqlClient } from '@/server/aflTradeIntelligence/outcomes/pgOutcomeSqlClient';
import { stageLocalAflTradeFitzRoyFixture } from '../testUtils/localFitzRoyStagingFixture';
import { registerOutcomesSchema } from './outcomesSchemaHarness';
import { appendRehearsalSourceAuthority } from '../testUtils/rehearsalSourceAuthority';

const { pool } = registerOutcomesSchema('afl_fitzroy_factual_rehearsal', { adminMax: 2, max: 4 });
const client = createPgAflOutcomeSqlClient(pool);

// Runs the PAV report loader against the real migrated schema, so a query naming a column the
// decoded-row table does not have fails here rather than against a local capture.
it('loads each decoded row with the AFL Tables identity from its identity candidate', async () => {
  const options = { provider: 'afl_tables', profile: 'hpn_player_stats' } as const;
  const source = createLocalAflTradeFitzRoyFactualRehearsalFixture(options).command.capture;
  await appendRehearsalSourceAuthority(client, source);
  const staged = await stageLocalAflTradeFitzRoyFixture(client, options);
  const { normalizationRunId } = staged.staging.normalization;
  const run = await pool.query<{ capture_id: string; season_year: number }>(
    `SELECT capture_id, season_year FROM outcome_provider_decoded_row
      WHERE normalization_run_id = $1 LIMIT 1`,
    [normalizationRunId]
  );
  const { capture_id: captureId, season_year: season } = run.rows[0]!;
  const identities = await pool.query<{ native_entity_id: string | null }>(
    `SELECT identity.native_entity_id
       FROM outcome_provider_decoded_row decoded
       LEFT JOIN outcome_provider_identity_candidate identity USING (provider_decoded_row_id)
      WHERE decoded.normalization_run_id = $1`,
    [normalizationRunId]
  );
  expect(identities.rows.some(({ native_entity_id }) => native_entity_id !== null)).toBe(true);

  const loaded = await loadLocalHpnPavSeasonRows(pool, { season, captureId });

  expect(loaded.normalizationRunId).toBe(normalizationRunId);
  expect(loaded.rows.map(({ nativeEntityId }) => nativeEntityId).sort()).toEqual(
    identities.rows.map(({ native_entity_id }) => native_entity_id).sort()
  );
  await expect(
    loadLocalHpnPavSeasonRows(pool, { season, captureId, normalizationRunId: 'missing-run' })
  ).rejects.toThrow(`No finalized normalization run for capture ${captureId}.`);
});
