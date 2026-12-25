import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { importedFiles, releaseTargets } from '../../Scripts/ci/release-targets.mjs';

describe('fantasy release targets', () => {
  it('decide what the deploy workflow releases on a push', () => {
    const workflow = readFileSync('.github/workflows/deploy-fantasy-gcp.yml', 'utf8');

    expect(workflow).toContain('node Scripts/ci/release-targets.mjs');
    expect(workflow).not.toContain('HEAD~1');
  });

  it('start from the entry points the images run', () => {
    const dockerfile = readFileSync('Dockerfile', 'utf8');

    expect(dockerfile).toContain('"tsx", "src/server/socketioServer.ts"]');
    expect(dockerfile).toContain('"tsx", "src/server/workers/enhancedDraftWorker.ts"]');
  });

  it('release the live-chat server when code it imports changes', () => {
    // The files of #2014 that the old path list missed.
    const targets = releaseTargets(['src/server/leagues/social/socialSocket.ts']);

    expect(targets).toEqual({ web: true, socket: true, worker: false, etl: false });
    expect(importedFiles('src/server/socketioServer.ts')).toContain('src/lib/serverAuth.ts');
  });

  it('leave the live-chat server running when only the website changes', () => {
    expect(releaseTargets(['src/components/league/social/GiphyPicker.tsx'])).toEqual({
      web: true,
      socket: false,
      worker: false,
      etl: false,
    });
  });

  it('release every image when the dependencies change, and only the ETL for its own files', () => {
    const noImports = () => new Set<string>();

    expect(releaseTargets(['package-lock.json'], noImports)).toEqual({
      web: true,
      socket: true,
      worker: true,
      etl: false,
    });
    expect(releaseTargets(['etl/run.R'], noImports)).toEqual({
      web: false,
      socket: false,
      worker: false,
      etl: true,
    });
  });
});
