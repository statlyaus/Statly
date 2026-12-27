import { expect, it } from 'vitest';

import { registerOutcomesSchema } from './outcomesSchemaHarness';

const { schemaName, pool } = registerOutcomesSchema('afl_hpn_historical_scope', {
  adminMax: 2,
  max: 2,
});

it('maps only exact 2011-2024 historical season keys and leaves the valuation scopes unchanged', async () => {
  const season = async (fn: string, key: string) =>
    (await pool.query<{ season: number | null }>(`SELECT ${fn}($1) AS season`, [key])).rows[0]!
      .season;
  expect(
    await season('outcome_hpn_pav_historical_season_scope_season', 'afl-men:hpn-pav-season-2011')
  ).toBe(2011);
  expect(
    await season('outcome_hpn_pav_historical_season_scope_season', 'afl-men:hpn-pav-season-2024')
  ).toBe(2024);
  for (const key of [
    'afl-men:hpn-pav-season-2010',
    'afl-men:hpn-pav-season-2025',
    'afl-men:hpn-pav-season-2026',
    'afl-men:hpn-pav-season-24',
    'afl-men:hpn-pav-season-2024x',
    'afl-men:2025-trades',
    ' afl-men:hpn-pav-season-2024',
  ]) {
    expect(await season('outcome_hpn_pav_historical_season_scope_season', key)).toBeNull();
  }
  // The trade-valuation scope policy is not widened.
  expect(await season('outcome_private_valuation_hpn_scope_season', 'afl-men:2025-trades')).toBe(
    2025
  );
  expect(await season('outcome_private_valuation_hpn_scope_season', 'afl-men:2026-trades')).toBe(
    2026
  );
  expect(
    await season('outcome_private_valuation_hpn_scope_season', 'afl-men:hpn-pav-season-2024')
  ).toBeNull();
});

it('binds the source-first projected-map verifier to either scope policy at the exact capture season', async () => {
  const definition = (
    await pool.query<{ definition: string }>(
      `SELECT pg_get_functiondef('outcome_hpn_source_first_projected_map_is_exact(text)'::regprocedure) AS definition`
    )
  ).rows[0]!.definition;
  expect(definition).toContain(
    "COALESCE(outcome_private_valuation_hpn_scope_season(content->>'valuationScopeKey'),outcome_hpn_pav_historical_season_scope_season(content->>'valuationScopeKey'))=source.anchor_season_year"
  );
  expect(definition).not.toContain(
    "AND outcome_private_valuation_hpn_scope_season(content->>'valuationScopeKey')=source.anchor_season_year"
  );
  // Valuation consumers keep their exact trade-scope policy.
  for (const consumer of [
    'admit_outcome_private_valuation_hpn_source',
    'outcome_private_valuation_hpn_source_authority_is_current',
  ]) {
    const source = (
      await pool.query<{ source: string }>(
        `SELECT string_agg(prosrc, ' ') AS source FROM pg_proc WHERE proname=$1 AND pronamespace=$2::regnamespace`,
        [consumer, schemaName]
      )
    ).rows[0]!.source;
    expect(source).not.toContain('outcome_hpn_pav_historical_season_scope_season');
  }
});
