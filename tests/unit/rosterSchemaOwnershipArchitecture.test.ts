import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const runtimePaths = ['src/app/api/leagues/[id]/actions/[userId]/route.ts'] as const;

function readWorkspaceFile(path: string): string {
  return readFileSync(join(process.cwd(), path), 'utf8');
}

describe('roster schema ownership architecture', () => {
  it('keeps roster tables and league-scoped ownership in Prisma migrations', () => {
    const baseline = readWorkspaceFile(
      'prisma/migrations/20261004000000_postgresql_baseline/migration.sql'
    );

    expect(baseline).toContain('CREATE TABLE "LeagueRoster" (');
    expect(baseline).toContain('CREATE TABLE "TeamAction" (');
    expect(baseline).toContain('CREATE TABLE "LeagueRosterPlayer" (');
    expect(baseline).toContain('"LeagueRosterPlayer_leagueId_playerId_key"');
  });

  it('does not manage the roster schema from request or service runtime code', () => {
    for (const path of runtimePaths) {
      const source = readWorkspaceFile(path);

      expect(source, path).not.toContain('ensureRosterTables');
      expect(source, path).not.toContain('information_schema');
      expect(source, path).not.toContain('pg_constraint');
      expect(source, path).not.toMatch(/CREATE TABLE[^;]+(?:LeagueRoster|TeamAction)/s);
    }
  });
});
