import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { refusal, releaseMigrations } from '../../Scripts/ci/fantasy-migration-gate.mjs';

describe('fantasy migration gate', () => {
  it('runs before the deploy workflow builds or rolls out an image', () => {
    const workflow = readFileSync('.github/workflows/deploy-fantasy-gcp.yml', 'utf8');
    const gate = workflow.indexOf('run: node Scripts/ci/fantasy-migration-gate.mjs');

    expect(gate).toBeGreaterThan(workflow.indexOf('google-github-actions/setup-gcloud'));
    expect(gate).toBeLessThan(workflow.indexOf('docker/build-push-action'));
    expect(gate).toBeLessThan(workflow.indexOf('gcloud run services update'));
  });

  it('reads the release from the fantasy migrations and rejects any other folder', () => {
    const names = releaseMigrations();

    expect(names).toContain('20261222100000_draft_season_id');
    expect(names).not.toContain('migration_lock.toml');
    expect(() => releaseMigrations('prisma/afl-trade-outcomes/migrations')).toThrow('baseline');
  });

  it('refuses every result except a recorded success', () => {
    const migrations = ['a', 'b', 'c'];

    expect(refusal({ succeeded: true, exitCode: undefined, migrations })).toBeNull();
    expect(refusal({ succeeded: false, exitCode: 22, migrations })).toBe(
      'The live database is missing migration b. Newer ones that may be missing too: c.'
    );
    expect(refusal({ succeeded: false, exitCode: 10, migrations })).toContain('statly_app');
    for (const exitCode of [undefined, 0, 1, 20, 137]) {
      expect(refusal({ succeeded: false, exitCode, migrations })).toContain('did not finish');
    }
  });
});
