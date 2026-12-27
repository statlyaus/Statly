import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('dependency and runtime hygiene', () => {
  it('removes unused UI packages and retains lucide-react as the sole icon library', () => {
    const packageJson = JSON.parse(read('package.json')) as {
      dependencies?: Record<string, string>;
    };
    const dependencies = packageJson.dependencies ?? {};

    expect(dependencies).not.toHaveProperty('react-icons');
    expect(dependencies).not.toHaveProperty('canvas-confetti');
    expect(dependencies).not.toHaveProperty('react-confetti');
    expect(dependencies).not.toHaveProperty('@heroicons/react');
    expect(dependencies).toHaveProperty('lucide-react');
  });

  it('aligns active application and ETL runtimes on Node 22', () => {
    const packageJson = JSON.parse(read('package.json')) as {
      engines?: { node?: string };
    };
    const etlPackageJson = JSON.parse(read('etl/package.json')) as {
      engines?: { node?: string };
    };
    const etlDockerfile = read('etl/Dockerfile');

    expect(packageJson.engines?.node).toBe('>=22 <23');
    expect(read('Dockerfile')).toContain('FROM node:22-alpine AS base');
    expect(existsSync(join(process.cwd(), 'functions/package.json'))).toBe(false);
    expect(read('firebase.json')).not.toContain('"functions"');
    expect(etlPackageJson.engines?.node).toBe('>=22 <23');
    expect(etlDockerfile.match(/FROM node:22-bookworm-slim/g)).toHaveLength(2);
    expect(etlDockerfile).toMatch(/FROM rocker\/r-ver:4\.5\.1@sha256:[0-9a-f]{64}/);
    expect(etlDockerfile).not.toContain('alpine');
    expect(etlDockerfile).not.toContain('node:18-alpine');
  });

  it('keeps independent nested-package quality scripts available', () => {
    const etlPackageJson = JSON.parse(read('etl/package.json')) as {
      scripts?: Record<string, string>;
    };

    expect(etlPackageJson.scripts).toMatchObject({
      build: expect.any(String),
      lint: expect.any(String),
      test: expect.any(String),
      typecheck: expect.any(String),
    });
    expect(etlPackageJson.scripts?.lint).not.toContain('--ext');
    expect(etlPackageJson.scripts).toMatchObject({
      lint: 'npm run lint:node && npm run lint:r',
      'lint:node': 'eslint . --max-warnings=0',
      'lint:r': `Rscript -e "invisible(parse(file = 'fetch_fw_round.R')); invisible(parse(file = 'fetch_fw_fixture.R')); invisible(parse(file = 'fetch_fw_results.R'))"`,
    });
  });

  it('delegates nested linting to package-local flat configurations', () => {
    const rootEslintConfig = read('eslint.config.js');

    expect(rootEslintConfig).toContain(`'etl/**'`);
    expect(existsSync(join(process.cwd(), 'etl', 'eslint.config.mjs'))).toBe(true);

    for (const generatedOutput of ['coverage', 'playwright-report', 'test-results']) {
      expect(rootEslintConfig).toContain(`'**/${generatedOutput}/**'`);
    }
  });

  it('keeps every workspace behind a pinned, fail-closed CI gate', () => {
    const workflow = read('.github/workflows/ci.yml');
    const gate = workflow.slice(workflow.indexOf('  ci-gate:'));

    expect(workflow).toContain('name: ETL');
    // The R checks and the ETL tests run on the live image's R, which its Dockerfile pins.
    const etl = workflow.slice(
      workflow.indexOf('  etl:'),
      workflow.indexOf('  outcomes-postgres:')
    );
    for (const script of ['lint:r', 'test:compiled']) {
      expect(etl).toContain(`bash -c "$(npm pkg get scripts.${script} | jq -r .)"`);
    }
    expect(read('etl/Dockerfile')).toMatch(/FROM rocker\/r-ver:4\.5\.1@sha256:/);
    expect(workflow).toContain('name: Unit tests');
    expect(workflow).toContain('name: Integration tests');
    expect(workflow).toContain('name: Browser tests');
    expect(gate).toContain('name: CI Gate');
    expect(gate).toContain('if: ${{ always() }}');
    expect(gate).toContain(`all(.[]; .result == "success")`);

    for (const job of [
      'typecheck',
      'etl',
      'unit-tests',
      'integration-tests',
      'browser-tests',
      'build',
      'container-images',
      'web-image',
    ]) {
      expect(gate).toContain(`      - ${job}`);
    }

    const build = workflow.slice(
      workflow.indexOf('  build:'),
      workflow.indexOf('  container-images:')
    );
    expect(build).toContain('run: npm run lint:ci');
    expect(build).toContain('run: npm run build\n');

    const typecheck = workflow.slice(workflow.indexOf('  typecheck:'), workflow.indexOf('  etl:'));
    for (const check of ['skills:check', 'docs:check', 'spell', 'typecheck', 'typecheck:tests']) {
      expect(typecheck).toContain(`run: npm run ${check}\n`);
    }
    expect(typecheck).toContain('node Scripts/ci/quarantine.mjs check --issues');

    const install = read('.github/actions/install/action.yml');
    for (const match of `${workflow}${install}`.matchAll(/uses:\s+[^@\s]+@([^\s]+)/g)) {
      expect(match[1]).toMatch(/^[a-f0-9]{40}$/);
    }
  });

  it('keeps every test file where it is typechecked and run', () => {
    // tsconfig.test.json and the Vitest configs only read these folders; etl/ and mobile/ have their own.
    const strays = execFileSync('git', ['ls-files'], { encoding: 'utf8' })
      .split('\n')
      .filter((file) => /\.(test|spec)\.[jt]sx?$|(^|\/)__tests__\//.test(file))
      .filter((file) => !/^(src|tests|etl|mobile)\//.test(file));

    expect(strays).toEqual([]);
  });

  it('restores node_modules only for the exact inputs of the install', () => {
    const install = read('.github/actions/install/action.yml');

    // The install generates the Prisma client, so a schema change must miss the cache.
    expect(install).toContain(
      "hashFiles('package.json', 'package-lock.json', 'prisma/schema.prisma')"
    );
    expect(install).not.toContain('restore-keys:');
    // Saved straight after the install, before a job can write into the tree.
    expect(install.indexOf('run: npm ci')).toBeLessThan(install.indexOf('actions/cache/save@'));
  });

  it('keeps the dead API placeholder absent and override policy documented', () => {
    expect(existsSync(join(process.cwd(), 'src/app/api/api.ts'))).toBe(false);

    const policy = read('docs/development/dependency-overrides.md');
    for (const dependency of ['zod', '@google-cloud/firestore', 'node-forge', 'jws']) {
      expect(policy).toContain(dependency);
    }
    expect(policy).toContain('Do not use a forced audit fix');
  });

  it('guards credential-like service-account filenames without blocking examples', () => {
    const docsCheck = read('Scripts/check-docs.mjs');

    expect(docsCheck).toContain('service[-_.]?account');
    expect(docsCheck).toContain('firebase[-_.]?(?:admin|credential)');
    expect(docsCheck).toContain('google[-_.]?(?:application[-_.]?)?credentials?');
    expect(docsCheck.indexOf('if (isExample) return false')).toBeLessThan(
      docsCheck.indexOf('const hasCredentialLikeName')
    );
  });
});

function read(relativePath: string): string {
  return readFileSync(join(process.cwd(), relativePath), 'utf8');
}
