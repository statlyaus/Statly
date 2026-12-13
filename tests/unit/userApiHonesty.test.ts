import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

const repoRoot = process.cwd();

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry) ? [path] : [];
  });
}

describe('user API honesty', () => {
  it('has no legacy /api/user routes remaining', () => {
    expect(existsSync(join(repoRoot, 'src/app/api/user'))).toBe(false);
  });

  it('has no stub user profile service left for any code to fake success through', () => {
    expect(existsSync(join(repoRoot, 'src/services/userProfileService.ts'))).toBe(false);

    const offenders = sourceFiles(join(repoRoot, 'src'))
      .filter((path) => /userProfileService|useUserProfile/.test(readFileSync(path, 'utf8')))
      .map((path) => relative(repoRoot, path));
    expect(offenders).toEqual([]);
  });

  it('shows no league selector or watchlist on /matches, since nothing persisted backs either', () => {
    const matchesPage = readFileSync(join(repoRoot, 'src/app/(app)/matches/page.tsx'), 'utf8');
    const matchCenter = readFileSync(
      join(repoRoot, 'src/components/advanced/RealTimeMatchCenter.tsx'),
      'utf8'
    );

    expect(matchesPage).not.toContain('<select');
    expect(matchesPage).not.toMatch(/watchlist/i);
    expect(matchCenter).not.toContain('My Players');
    expect(matchCenter).not.toMatch(/watchlist/i);
  });
});
