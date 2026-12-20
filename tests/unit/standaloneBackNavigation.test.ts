import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { isImmersiveAppPath } from '@/components/navigation/AppLayout';

/**
 * Apple HIG, "Going full screen" and "Navigation": people always have a way back. public/manifest.json
 * sets `display: standalone`, so Statly added to a home screen opens with no browser Back button,
 * address bar or iOS swipe-back. Every page therefore needs its own way out: the signed-in app bar
 * (AppLayout), the tipping header (TippingAppShell), the public header (PublicSiteShell), or a
 * link home on pages that have neither.
 */

const appDir = path.resolve(__dirname, '../../src/app');
const shell = /<(?:AppLayout|PublicSiteShell|TippingAppShell)\b/;
const linkHome = /\b(?:href|homeHref)=(?:"\/"|\{'\/'\})/;
const rendersMarkup = /<\/|\/>/;

// Owner-only private readers and API handlers: not pages anyone reaches from the installed app.
const skipped = [path.join(appDir, 'api'), path.join(appDir, 'dev')];
const routeFile = /^(?:page|not-found|error|global-error)\.tsx$/;

function routeFiles(dir: string): string[] {
  if (skipped.includes(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return routeFiles(full);
    return routeFile.test(entry.name) ? [full] : [];
  });
}

const read = (file: string) => fs.readFileSync(file, 'utf8');

/** The file, or a component it imports from its own folder, renders a shell or links home. */
function hasOwnWayOut(file: string): boolean {
  const source = read(file);
  if (shell.test(source) || linkHome.test(source)) return true;
  return [...source.matchAll(/from '\.\/([^']+)'/g)].some(([, name]) => {
    const sibling = path.join(path.dirname(file), `${name}.tsx`);
    return fs.existsSync(sibling) && shell.test(read(sibling));
  });
}

/** A layout at or above the file's folder wraps it in a shell. global-error replaces every layout. */
function wrappedByShell(file: string): boolean {
  if (path.basename(file) === 'global-error.tsx') return false;
  for (let dir = path.dirname(file); dir.startsWith(appDir); dir = path.dirname(dir)) {
    const layout = path.join(dir, 'layout.tsx');
    if (fs.existsSync(layout) && shell.test(read(layout))) return true;
  }
  return false;
}

const urlPath = (file: string) =>
  `/${path
    .relative(appDir, path.dirname(file))
    .split(path.sep)
    .filter((segment) => segment && !segment.startsWith('('))
    .join('/')}`;

describe('home-screen app: no page is a dead end', () => {
  const files = routeFiles(appDir);

  it('finds the route files', () => {
    expect(files.length).toBeGreaterThan(50);
  });

  it.each(files.map((file) => [path.relative(appDir, file), file]))(
    '%s has a way back without browser chrome',
    (_name, file) => {
      // Pages that only redirect or call notFound() render nothing of their own.
      if (!rendersMarkup.test(read(file))) return;
      // The draft room hides the app bar on purpose (#1773); it keeps its own Back to drafts bar.
      if (path.basename(file) === 'page.tsx' && isImmersiveAppPath(urlPath(file))) {
        expect(read(file)).toMatch(/<DraftRoomBar\b/);
        return;
      }
      expect(wrappedByShell(file) || hasOwnWayOut(file)).toBe(true);
    }
  );

  // A plain link to an API route opens the response in the app window. A failed export would leave
  // raw JSON on screen with nothing to tap. `download` saves the file and keeps the page in place.
  it('every link to an API route downloads instead of navigating', () => {
    const sourceFiles = (dir: string): string[] =>
      fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) return full === path.join(appDir, 'dev') ? [] : sourceFiles(full);
        return /\.tsx$/.test(entry.name) && !/\.test\.tsx$/.test(entry.name) ? [full] : [];
      });
    const srcDir = path.resolve(appDir, '..');
    const apiLinks = sourceFiles(srcDir).flatMap((file) =>
      [...read(file).matchAll(/<a\b[^>]*href=\{?["'`]\/api\/[^>]*>/g)].map(([tag]) => ({
        file: path.relative(srcDir, file),
        tag,
      }))
    );
    expect(apiLinks.filter(({ tag }) => !/\sdownload\b/.test(tag))).toEqual([]);
  });
});
