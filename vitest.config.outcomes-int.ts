/// <reference types="vitest" />
import path from 'node:path';

import { defineConfig } from 'vitest/config';

import { OutcomesShardSequencer } from './tests/testUtils/durationShardSequencer';

const root = import.meta.dirname;

export default defineConfig({
  envDir: false,
  root,
  resolve: { alias: { '@': path.resolve(root, 'src') } },
  oxc: { jsx: { runtime: 'automatic' } },
  test: {
    name: 'outcomes-postgres-integration',
    environment: 'node',
    include: ['tests/outcomes-integration/**/*.test.ts'],
    globals: true,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    // Each file gets its own database (tests/testUtils/outcomesDatabasePerFile.setup.ts). The
    // outcomes SQL takes transaction advisory locks keyed by hashtextextended(<text key>, 0) with no
    // schema component, and advisory locks are per database. The fixtures are content-addressed, so
    // two files sharing one database take identical keys: PR #763 ran four workers on one database
    // and saw cross-file lock waits, a try-lock failing with "changed concurrently", and timeouts.
    // Roles are server-wide, so the global setup creates them once before any file starts.
    // Four workers fill the 4-core CI runner. That needs PostgreSQL's `jit=off`: with JIT on, two
    // already saturated it. A laptop running the suite in Docker keeps two.
    globalSetup: ['tests/testUtils/outcomesParallelDatabases.globalSetup.ts'],
    setupFiles: ['tests/testUtils/outcomesDatabasePerFile.setup.ts'],
    fileParallelism: true,
    maxWorkers: process.env.CI ? 4 : 2,
    // The per-file database is dropped by the setup file's afterAll, which must run after the
    // file's own afterAll hooks have closed their pools. CI shards by measured file duration, not
    // by path hash; see docs/development/testing.md before changing the shard count.
    sequence: { hooks: 'stack', sequencer: OutcomesShardSequencer },
    reporters: ['default'],
  },
});
