#!/usr/bin/env node
// Builds the zip uploaded to the Chrome Web Store. See docs/runbooks/extension-release.md.

import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(import.meta.dirname, '..');

const isForUsers = (match) => !match.startsWith('http://localhost');

/** Writes the zip into `outputDir` and returns its path. */
export function packageExtension(outputDir = join(repoRoot, 'dist')) {
  const staging = mkdtempSync(join(tmpdir(), 'statly-extension-'));
  try {
    cpSync(join(repoRoot, 'extension'), staging, {
      recursive: true,
      filter: (path) => basename(path) !== 'README.md' && basename(path) !== '.DS_Store',
    });

    // Local development pairs with localhost. Nobody who installs from the store needs to allow it.
    const manifestPath = join(staging, 'manifest.json');
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    manifest.host_permissions = manifest.host_permissions.filter(isForUsers);
    for (const script of manifest.content_scripts)
      script.matches = script.matches.filter(isForUsers);
    writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

    mkdirSync(outputDir, { recursive: true });
    const zipPath = join(resolve(outputDir), `statly-companion-${manifest.version}.zip`);
    // `zip` adds to an archive that is already there, which would keep files since deleted.
    rmSync(zipPath, { force: true });
    execFileSync('zip', ['-q', '-X', '-r', zipPath, '.'], { cwd: staging });
    return zipPath;
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(packageExtension());
}
