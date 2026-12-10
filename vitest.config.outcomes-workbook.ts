/// <reference types="vitest" />
import path from 'node:path';

import { defineConfig } from 'vitest/config';

const root = import.meta.dirname;

export default defineConfig({
  resolve: { alias: { '@': path.resolve(root, 'src') } },
  test: {
    name: 'outcomes-development-workbook',
    environment: 'node',
    include: ['tests/workbook-integration/**/*.test.ts'],
    globals: true,
    testTimeout: 120_000,
    hookTimeout: 120_000,
    reporters: ['default'],
  },
});
