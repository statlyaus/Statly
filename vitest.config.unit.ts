/// <reference types="vitest" />
import path from 'node:path';

import { defineConfig } from 'vitest/config';

import { UnitShardSequencer } from './tests/testUtils/durationShardSequencer';

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
    },
  },
  oxc: {
    jsx: { runtime: 'automatic' },
  },
  test: {
    // Building a jsdom window costs about 0.45 seconds a file, and most .ts files never touch one.
    // JSX files get jsdom and the rest get Node; a .ts file that needs a DOM starts with
    // `// @vitest-environment jsdom`. Colocated source tests run in both projects.
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          environment: 'node',
          include: ['tests/unit/**/*.test.ts', 'src/**/*.{test,spec}.{ts,js,mjs,cjs,mts,cts}'],
        },
      },
      {
        extends: true,
        test: {
          name: 'unit-dom',
          environment: 'jsdom',
          include: ['tests/unit/**/*.test.tsx', 'src/**/*.{test,spec}.{tsx,jsx}'],
        },
      },
    ],
    exclude: ['**/node_modules/**', '**/tmp/**'],
    globals: true,
    clearMocks: true,
    // Ordinary tests stay bounded; the heavy retained native-PAV graph tests declare an explicit
    // 120_000 budget at the call site. See docs/development/testing.md, "Timeout budgets".
    testTimeout: 30_000,
    pool: 'threads',
    // The CI runner has four cores. The heaviest files peak under 400 MB of heap each.
    maxWorkers: 4,
    sequence: { sequencer: UnitShardSequencer },
    setupFiles: ['tests/setup/unit.setup.ts'],
    // Coverage is off by default: V8 instrumentation measured a 66% slowdown on the heavy
    // native-PAV files and no gate reads the report. Opt in with --coverage.enabled=true.
    coverage: {
      enabled: false,
      exclude: ['**/.next/**', '**/tmp/**'],
      reportsDirectory: 'coverage/unit',
      provider: 'v8',
      reporter: ['text', 'lcov'],
    },
    passWithNoTests: false,
    logHeapUsage: true,
  },
});
