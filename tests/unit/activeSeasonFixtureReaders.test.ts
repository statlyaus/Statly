import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

// A league keeps last season's rounds and matchups as history once it starts a new season, and its
// rules version still names last season's fixture until the new one is published. So "the league's
// rounds" are those of its active season at the current version, never the version alone. Every
// server read goes through currentFixtureRoundWhere or currentFixtureMatchupWhere.
const HELPER = 'src/server/leagues/activeSeason.ts';
const ROOTS = ['src/server', 'src/app/api'];

// A rules version matched directly, in any `where`, instead of through the helpers.
const VERSION_ALONE = /\bwhere:\s*\{[^{}]*\bfixtureVersion\b/;
// A version matched through a relation (`matchup: { fixtureVersion }`): the filter around it must name
// the season.
const RELATION_VERSION =
  /\b(?:matchups?|competitionRounds?):\s*(?:\{\s*(?:is|some|every|none):\s*)?\{[^{}]*\bfixtureVersion\b(?!:\s*true)/g;
// A league and a version in one object, wherever it is built: a filter kept in a variable, or the
// input of a helper. It must name the season too, or the round a new row belongs to.
const VERSION_KEY = /\bfixtureVersion\b(?!:\s*(?:true|number)\b)(?=\s*[:,}])/g;
const RAW_TABLE = /`[^`]*"League(?:CompetitionRound|Matchup)"[^`]*`/g;
// The start of a round or matchup filter by league. The rest of it must name a season or the row ids.
const BY_LEAGUE =
  /\.league(?:CompetitionRound|Matchup)\.\w+\(\s*\{\s*where:\s*(?=\{\s*leagueId\b)/g;
const SCOPED = /\bseasonId\b|\bid:|\bcurrentFixture(?:Round|Matchup)Where\b/;

/** The text of the object literal that opens at `start`. */
function objectAt(source: string, start: number): string {
  let depth = 0;
  for (let index = start; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1;
    if (source[index] === '}' && (depth -= 1) === 0) return source.slice(start, index + 1);
  }
  return source.slice(start);
}

/** The start of the object literal around `position`, or -1. */
function enclosingObject(source: string, position: number): number {
  let depth = 0;
  for (let index = position - 1; index >= 0; index -= 1) {
    if (source[index] === '}') depth += 1;
    if (source[index] === '{' && (depth -= 1) < 0) return index;
  }
  return -1;
}

/** An object's own text, with the objects nested in it blanked. */
function ownKeys(object: string): string {
  let depth = 0;
  return [...object]
    .filter((char) => {
      if (char === '{') depth += 1;
      const own = depth <= 1;
      if (char === '}') depth -= 1;
      return own;
    })
    .join('');
}

function problems(source: string): string[] {
  const relationWithoutSeason = [...source.matchAll(RELATION_VERSION)].some(
    (match) => !/\bseasonId\b/.test(ownKeys(objectAt(source, enclosingObject(source, match.index))))
  );
  const objectWithoutSeason = [...source.matchAll(VERSION_KEY)].some((match) => {
    const start = enclosingObject(source, match.index);
    // `leagueId_fixtureVersion_round` names one round: a league never reuses a version.
    if (start < 0 || /leagueId_fixtureVersion_round:\s*$/.test(source.slice(0, start)))
      return false;
    const keys = ownKeys(objectAt(source, start));
    return (
      /\bleagueId\b\s*[:,}]/.test(keys) && !/\b(?:season|seasonId|competitionRoundId)\b/.test(keys)
    );
  });
  const rawWithoutSeason = [...source.matchAll(RAW_TABLE)].some(
    ([sql]) => !sql.includes('"seasonId"')
  );
  const leagueWide = [...source.matchAll(BY_LEAGUE)].some(
    (match) => !SCOPED.test(objectAt(source, match.index + match[0].length))
  );
  return [
    ...(VERSION_ALONE.test(source) || relationWithoutSeason || objectWithoutSeason
      ? ['matches a fixture version without its season']
      : []),
    ...(rawWithoutSeason ? ['reads rounds or matchups in raw SQL without a season'] : []),
    ...(leagueWide ? ['reads rounds or matchups of every season'] : []),
  ];
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
  });
}

describe('current fixture readers', () => {
  const files = ROOTS.flatMap((root) => sourceFiles(join(process.cwd(), root)))
    .map((path) => relative(process.cwd(), path))
    .filter((path) => path !== HELPER);

  it('scans the server and API sources', () => {
    expect(files.length).toBeGreaterThan(100);
  });

  it('reads a league fixture only through the active season helper', () => {
    const offenders = files.flatMap((path) =>
      problems(readFileSync(path, 'utf8')).map((problem) => `${path}: ${problem}`)
    );
    expect(offenders).toEqual([]);
  });

  it('catches reads that would return last season’s fixture', () => {
    for (const source of [
      "count({ where: { leagueId, fixtureVersion, phase: 'REGULAR' } })",
      'await tx.leagueCompetitionRound.count({\n  where: { leagueId, round },\n})',
      "prisma.leagueMatchup.findMany({ where: { leagueId, status: { not: 'FINAL' } } })",
      "const filter = { leagueId, fixtureVersion: version, phase: 'REGULAR' };",
      "findMany({ where: { leagueId, status: 'FINAL', matchup: { fixtureVersion, phase } } })",
      'findMany({ where: { leagueId, matchup: { is: { fixtureVersion } } } })',
      'tx.$queryRaw`SELECT id FROM "LeagueMatchup" WHERE "leagueId" = ${leagueId}`',
    ]) {
      expect(problems(source), source).toHaveLength(1);
    }
  });

  it('allows the shared rule, one season’s rows and rows named by id', () => {
    for (const source of [
      'where: { ...currentFixtureRoundWhere({ leagueId, seasonId, fixtureVersion }), round },',
      'where: currentFixtureMatchupWhere({ leagueId, seasonId, fixtureVersion }),',
      'tx.leagueCompetitionRound.deleteMany({ where: { leagueId, seasonId } })',
      'tx.leagueMatchup.findMany({ where: { leagueId, id: { in: matchupIds } } })',
      'findMany({ where: { leagueId, seasonId, matchup: { fixtureVersion, phase } } })',
      'update({ where: { leagueId_fixtureVersion_round: { leagueId, fixtureVersion, round } } })',
      'create({ data: { leagueId, competitionRoundId, fixtureVersion, round } })',
      'tx.$queryRaw`SELECT 1 FROM "LeagueCompetitionRound" WHERE "seasonId" = ${seasonId}`',
    ]) {
      expect(problems(source), source).toEqual([]);
    }
  });
});
