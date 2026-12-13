import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = process.cwd();

function listSourceFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listSourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.|\.spec\./.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

describe('public client bundle boundaries', () => {
  it('keeps framer-motion and MotionPreferenceProvider out of root layout and public routes', () => {
    const files = [
      path.join(REPO_ROOT, 'src/app/layout.tsx'),
      ...listSourceFiles(path.join(REPO_ROOT, 'src/app/(public)')),
    ];

    const violations: string[] = [];
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      if (
        /from\s+['"]framer-motion['"]/.test(content) ||
        /MotionPreferenceProvider/.test(content)
      ) {
        violations.push(path.relative(REPO_ROOT, file));
      }
    }

    expect(violations).toEqual([]);
  });

  it('lazy-loads PlayerChart dynamically instead of statically importing chart.js in PlayerDetail', () => {
    const content = fs.readFileSync(
      path.join(REPO_ROOT, 'src/components/players/PlayerDetail.tsx'),
      'utf8'
    );

    expect(content).not.toMatch(/^import\s+PlayerChart\s+from\s+['"]\.\/PlayerChart['"]/m);
    expect(content).toMatch(/dynamic\(\(\)\s*=>\s*import\(['"]\.\/PlayerChart['"]\)/);
  });
});
