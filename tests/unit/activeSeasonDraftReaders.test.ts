import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

// A league keeps last season's draft as history once it starts a new season, so "the league's
// draft" is the draft of its active season. Every server read goes through
// src/server/draft/activeSeasonDraft.ts; reading a draft by league alone, or taking the latest of a
// league's drafts, would return last season's draft to the new season.
const HELPER = 'src/server/draft/activeSeasonDraft.ts';
const ROOTS = ['src/server', 'src/app/api'];

const BANNED: Array<{ pattern: RegExp; why: string }> = [
  { pattern: /drafts\[0\]/, why: 'take the active season draft with activeSeasonDraftOf' },
  {
    pattern: /\.draft\.\w+\(\s*\{\s*where:\s*\{\s*leagueId\b/,
    why: 'read the league draft with findActiveSeasonDraft or activeSeasonDraftWhere',
  },
  {
    pattern: /\bdraft:\s*\{\s*leagueId\b/,
    why: 'filter picks and order rows by activeSeasonDraftWhere',
  },
  {
    pattern: /\bdrafts:\s*\{(?:[^{}]|\{[^{}]*\})*\btake:\s*1\b/,
    why: 'include the league draft with ACTIVE_SEASON_DRAFT',
  },
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe('active season draft readers', () => {
  const files = ROOTS.flatMap((root) => sourceFiles(join(process.cwd(), root)))
    .map((path) => relative(process.cwd(), path))
    .filter((path) => path !== HELPER);

  it('scans the server and API sources', () => {
    expect(files.length).toBeGreaterThan(100);
  });

  it('reads a league draft only through the active season helper', () => {
    const offenders = files.flatMap((path) => {
      const source = readFileSync(path, 'utf8');
      return BANNED.filter(({ pattern }) => pattern.test(source)).map(
        ({ why }) => `${path}: ${why}`
      );
    });
    expect(offenders).toEqual([]);
  });

  it('catches the patterns it bans', () => {
    const samples = [
      'const draft = league.drafts[0] ?? null;',
      'await tx.draft.findUnique({\n  where: { leagueId },',
      'where: { draft: { leagueId } }',
      "drafts: { orderBy: { createdAt: 'desc' }, take: 1 },",
    ];
    samples.forEach((sample, index) => expect(BANNED[index].pattern.test(sample)).toBe(true));
  });
});
