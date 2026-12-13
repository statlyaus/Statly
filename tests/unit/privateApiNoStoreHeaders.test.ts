import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const PRIVATE_ROUTE_ROOTS = [
  'src/app/api/admin',
  'src/app/api/drafts',
  'src/app/api/leagues',
] as const;

const PRIVATE_CACHE_MARKERS = [
  'PRIVATE_NO_STORE_HEADERS',
  'privateHeaders',
  'withLeagueSocialRoute',
  'no-store',
  'private, max-age=0, must-revalidate',
] as const;

function collectRouteFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectRouteFiles(full));
    } else if (entry.name === 'route.ts') {
      results.push(full);
    }
  }
  return results;
}

describe('private API GET cache headers', () => {
  it('sets explicit private no-store cache headers on every admin, draft, and league GET route', () => {
    const root = process.cwd();
    const missing: string[] = [];

    for (const relRoot of PRIVATE_ROUTE_ROOTS) {
      for (const fullPath of collectRouteFiles(join(root, relRoot))) {
        const source = readFileSync(fullPath, 'utf8');
        if (!source.includes('export async function GET')) continue;
        const hasPrivateCacheHeader = PRIVATE_CACHE_MARKERS.some((marker) =>
          source.includes(marker)
        );
        if (!hasPrivateCacheHeader) {
          missing.push(fullPath.slice(root.length + 1));
        }
      }
    }

    expect(missing).toEqual([]);
  });
});
