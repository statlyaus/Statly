import { expect, it } from 'vitest';
import { registerHpnFinalizationFixture } from '../testUtils/hpnFinalizationFixture';
import {
  inflateHpnInputSetToSeasonScale,
  measureHpnInputFinalization,
} from '../testUtils/hpnInputSetScaleFixture';

// Migration 0240 bounds HPN PAV season input finalization to memory and time proportional to its
// content. This suite builds one genuine input set through every owner, inflates it to further
// input sets (see inflateHpnInputSetToSeasonScale), and runs the deployed finalization beside the
// exact pre-0240 definition, derived from the deployed one by reversing 0240's own fragments.
const fixture = registerHpnFinalizationFixture();

// A genuine AFLM season: 216 completed matches, 23 players a side from two providers.
const SEASON_MATCHES = 216;
// The finalizing backend's peak resident set, including the shared buffers it touches. The
// pre-0240 finalization is cancelled once it exceeds this bound.
const SEASON_PEAK_RESIDENT_KIB = 1024 * 1024;
const SEASON_FINALIZATION_MS = 10 * 60 * 1000;

it('analyses the input set before finalizing it', async () => {
  // The fixture's input set is far below autovacuum's threshold, so only the build can have done it.
  const { rows } = await fixture.pool.query(
    `SELECT count(*)::INTEGER AS columns FROM pg_stats
      WHERE schemaname=$1 AND tablename='outcome_hpn_pav_input_row' AND attname='input_set_id'`,
    [fixture.schemaName]
  );
  expect(rows).toEqual([{ columns: 1 }]);
});

it.runIf(process.env.STATLY_RUN_MEMORY_BENCHMARKS === '1')(
  'finalizes a genuine-scale season in bounded memory and time where the pre-0240 finalization did not',
  async () => {
    const { databaseUrl, schemaName, pool, sourceInputSetId, pre0240Finalization } = fixture;
    const session = await pool.connect();
    let inputSetId: string;
    try {
      await session.query('BEGIN');
      inputSetId = await inflateHpnInputSetToSeasonScale(session, sourceInputSetId, {
        label: 'finalization-season',
        matches: SEASON_MATCHES,
      });
      await session.query('COMMIT');
    } catch (error) {
      await session.query('ROLLBACK');
      throw error;
    } finally {
      session.release();
    }
    // Autovacuum may or may not have analysed the season by now. Like production, each finalizing
    // transaction analyses the input set's tables first, unless autovacuum holds their lock right then.
    const size = await pool.query<{ rows: number; content_bytes: number }>(
      `SELECT (SELECT count(*)::INTEGER FROM outcome_hpn_pav_input_row WHERE input_set_id=$1) AS rows,
            octet_length(input_set_canonical_json) AS content_bytes
       FROM outcome_hpn_pav_input_set WHERE input_set_id=$1`,
      [inputSetId]
    );
    expect(size.rows[0]!.rows).toBeGreaterThan(20_000);
    const deployed = await measureHpnInputFinalization(databaseUrl, schemaName, inputSetId, {
      timeoutMs: SEASON_FINALIZATION_MS,
      cancelAboveKib: SEASON_PEAK_RESIDENT_KIB,
    });
    const original = await measureHpnInputFinalization(databaseUrl, schemaName, inputSetId, {
      finalizer: pre0240Finalization,
      timeoutMs: SEASON_FINALIZATION_MS,
      cancelAboveKib: SEASON_PEAK_RESIDENT_KIB,
    });
    console.info('HPN season finalization', { size: size.rows[0], deployed, original });
    expect(deployed.error).toBeNull();
    expect(deployed.peakResidentKib).toBeLessThan(SEASON_PEAK_RESIDENT_KIB);
    expect(deployed.milliseconds).toBeLessThan(SEASON_FINALIZATION_MS);
    // The original either exceeded the memory bound or ran out of the time the deployed one met.
    expect(original.error).not.toBeNull();
    expect(original.exceededMemoryBound || /statement timeout/.test(original.error ?? '')).toBe(
      true
    );
  },
  1_800_000
);
