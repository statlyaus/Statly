import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { packageExtension } from '../../Scripts/package-extension.mjs';

type Manifest = {
  name: string;
  version: string;
  description: string;
  host_permissions: string[];
  icons: Record<string, string>;
  action: { default_popup: string; default_icon: Record<string, string> };
  background: { service_worker: string };
  content_scripts: { js: string[]; matches: string[] }[];
  web_accessible_resources: { resources: string[] }[];
};

const outputDir = mkdtempSync(join(tmpdir(), 'statly-extension-'));
let zipPath = '';
let files: string[] = [];
let manifest: Manifest;

beforeAll(() => {
  zipPath = packageExtension(outputDir);
  files = execFileSync('unzip', ['-Z1', zipPath], { encoding: 'utf8' }).trim().split('\n');
  manifest = JSON.parse(
    execFileSync('unzip', ['-p', zipPath, 'manifest.json'], { encoding: 'utf8' })
  );
});

afterAll(() => rmSync(outputDir, { recursive: true, force: true }));

describe('the package uploaded to the Chrome Web Store', () => {
  it('has the manifest at its root and is named after the version', () => {
    expect(files).toContain('manifest.json');
    expect(zipPath.endsWith(`statly-companion-${manifest.version}.zip`)).toBe(true);
  });

  it('keeps the name and description within the store limits', () => {
    expect(manifest.name.length).toBeLessThanOrEqual(75);
    expect(manifest.description.length).toBeLessThanOrEqual(132);
  });

  it('asks for no access to localhost', () => {
    expect(manifest.host_permissions).toEqual(['https://fantasy.statly.com.au/*']);
    expect(manifest.content_scripts.flatMap((script) => script.matches).join()).not.toContain(
      'localhost'
    );
  });

  it('holds every file of the extension except its developer notes', () => {
    const extensionDir = resolve(__dirname, '../../extension');
    const source = readdirSync(extensionDir, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && !['README.md', '.DS_Store'].includes(entry.name))
      .map((entry) => relative(extensionDir, join(entry.parentPath, entry.name)));
    expect(files.filter((name) => !name.endsWith('/')).sort()).toEqual(source.sort());
  });

  it('names only files that are in the package', () => {
    const named = [
      manifest.background.service_worker,
      manifest.action.default_popup,
      ...manifest.content_scripts.flatMap((script) => script.js),
      ...manifest.web_accessible_resources.flatMap((entry) => entry.resources),
      ...Object.values(manifest.icons),
      ...Object.values(manifest.action.default_icon),
    ];
    expect(files).toEqual(expect.arrayContaining(named));
  });

  it('has each icon at the size it is listed under', () => {
    expect(Object.keys(manifest.icons)).toContain('128');
    for (const [size, path] of Object.entries(manifest.icons)) {
      const png = readFileSync(resolve(__dirname, '../../extension', path));
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([Number(size), Number(size)]);
    }
  });
});
