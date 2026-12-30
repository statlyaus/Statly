import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { resolveEtlRuntimePaths, resolveFetchPipelineTimeout } from '../../etl/fetchPipeline';

const repositoryRoot = process.cwd();

describe('ETL source-of-truth architecture', () => {
  it('resolves the same ETL assets from source and compiled runtimes', () => {
    const sourcePaths = resolveEtlRuntimePaths('/workspace/etl');
    const compiledPaths = resolveEtlRuntimePaths('/workspace/etl/dist');

    expect(sourcePaths).toEqual({
      etlRoot: '/workspace/etl',
      fetcher: '/workspace/etl/fetch_fw_round.R',
      processor: '/workspace/etl/dist/processFootywireData.js',
    });
    expect(compiledPaths).toEqual(sourcePaths);
  });

  it('keeps one real fetcher and one canonical processor', () => {
    expect(exists('etl/fetch_fw_round.R')).toBe(true);
    expect(exists('etl/processFootywireData.ts')).toBe(true);
    expect(exists('etl/fetch_fw_round.py')).toBe(false);
    expect(exists('etl/ingestFootywire.ts')).toBe(false);
    expect(exists('src/scrapeFootywireStats.ts')).toBe(false);
  });

  it('routes live and historical ingestion through the shared pipeline', () => {
    const liveGuard = read('etl/liveGuard.ts');
    const backfill = read('etl/backfill.ts');
    const fetchPipeline = read('etl/fetchPipeline.ts');
    const processor = read('etl/processFootywireData.ts');

    expect(liveGuard).toContain(
      "import { runFetchPipeline, runFixturePipeline, runResultPipeline } from './fetchPipeline'"
    );
    expect(liveGuard).toContain('fetch: runFetchPipeline');
    expect(liveGuard).toContain('fetch: runResultPipeline');
    expect(liveGuard).toContain('await runResultPipeline({');
    expect(backfill).toContain(
      "import { runFetchPipeline, runFixturePipeline } from './fetchPipeline'"
    );
    expect(backfill).toContain('backfillMode: true');
    expect(backfill).toContain('Backfill failed for ${failures.length} round(s)');
    expect(backfill).toContain('process.exitCode = 1');
    expect(fetchPipeline).toContain("spawnSync('Rscript', ['--version']");
    expect(fetchPipeline).toContain("from 'stream/promises'");
    expect(fetchPipeline).toContain('processorInput');
    expect(fetchPipeline).toContain('fetcher output pipe failed');
    expect(resolveFetchPipelineTimeout({ season: 2026 })).toBe(300_000);
    expect(resolveFetchPipelineTimeout({ season: 2026, backfillMode: true })).toBeNull();
    expect(
      resolveFetchPipelineTimeout({ season: 2026, backfillMode: true, timeoutMs: 60_000 })
    ).toBe(60_000);
    const statsIngest = read('etl/statsIngest.ts');
    expect(processor).toContain("from './normalizePlayerRow'");
    expect(processor).toContain('completePlayerStatRows(parsedLines, matchUids)');
    expect(statsIngest).toContain('normalizePlayerRow(raw)');
    expect(processor).toContain('process.exitCode = 1');
  });

  it('loads the AFL fixture through the same fitzRoy pipeline before stats', () => {
    const liveGuard = read('etl/liveGuard.ts');
    const backfill = read('etl/backfill.ts');
    const fixtureFetcher = read('etl/fetch_fw_fixture.R');
    const fixtureProcessor = read('etl/processFixtureData.ts');

    expect(fixtureFetcher).toContain('fetch_fixture(season = season, source = "footywire")');
    expect(fixtureProcessor).toContain("from './fixtureIngest'");
    expect(fixtureProcessor).toContain("from './fixtureStore'");
    expect(fixtureProcessor).toContain('pgFixtureStore');
    expect(fixtureProcessor).toContain('process.exitCode = 1');
    expect(liveGuard).toContain('await refreshFixtureIfDue()');
    expect(liveGuard).toContain('skipping this cycle');
    expect(backfill).toContain('await runFixturePipeline({ season, timeoutMs: null })');
    expect(backfill).toMatch(/failures\.push\(`\$\{season\} fixture`\)/);
  });

  it('preserves row types in R and normalizes numeric fields before processing', () => {
    const fetcher = read('etl/fetch_fw_round.R');
    const normalizer = read('etl/normalizePlayerRow.ts');
    const processor = read('etl/processFootywireData.ts');

    expect(fetcher).toContain('df[row_index, , drop = FALSE]');
    expect(fetcher).not.toContain('apply(df, 1');
    expect(normalizer).toContain("requiredFiniteNumber(row.season, 'season')");
    expect(normalizer).toContain('PLAYER_NUMERIC_FIELDS.flatMap');
    expect(normalizer).toContain('value === undefined ? []');
    expect(processor).not.toContain('function normalizePlayerRow');
  });

  it('keeps deployment and operator guidance on the canonical contract', () => {
    const deployment = read('etl/deploy.sh');
    const etlPackageJson = JSON.parse(read('etl/package.json')) as {
      dependencies?: Record<string, string>;
    };
    const etlReadme = read('etl/README.md');
    const rootReadme = read('README.md');

    expect(deployment).toContain('DATABASE_URL=');
    expect(deployment).not.toContain('FIREBASE_SERVICE_ACCOUNT_JSON_BASE64');
    expect(etlPackageJson.dependencies).not.toHaveProperty('firebase-admin');
    expect(deployment).toContain('Rscript -e');
    expect(deployment).not.toContain('python3');
    expect(etlReadme).toMatch(/streams the R\s+fetcher output directly/i);
    expect(rootReadme).toMatch(/there is no mock-data\s+fallback/);
  });
});

function exists(relativePath: string): boolean {
  return existsSync(join(repositoryRoot, relativePath));
}

function read(relativePath: string): string {
  return readFileSync(join(repositoryRoot, relativePath), 'utf8');
}
