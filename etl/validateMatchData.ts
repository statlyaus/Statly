#!/usr/bin/env node
import { Pool } from 'pg';

let sharedPool: Pool | null = null;

function getPool(): Pool {
  if (sharedPool) return sharedPool;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL environment variable is required');
  }
  sharedPool = new Pool({ connectionString, max: 2 });
  return sharedPool;
}

interface ValidationResult {
  matchUid: string;
  success: boolean;
  errors: string[];
  warnings: string[];
  stats: {
    totalPlayers: number;
    scoreValidation: {
      calculated: { home: number; away: number };
      expected: { home: number; away: number };
      difference: { home: number; away: number };
    };
    disposalsValidation: {
      validPlayers: number;
      invalidPlayers: number;
      validationRate: number;
    };
  };
}

type StatRowRecord = {
  playerName: string;
  team: string;
  teamAbbr: string;
  statsJson: Record<string, unknown> | null;
};

/**
 * Validate player statistics for a given match in PostgreSQL (`AflMatch`, `PlayerMatchStat`, and
 * official scores from `AflMatchResult`).
 */
async function validateMatch(matchUid: string, pool: Pool = getPool()): Promise<ValidationResult> {
  const result: ValidationResult = {
    matchUid,
    success: true,
    errors: [],
    warnings: [],
    stats: {
      totalPlayers: 0,
      scoreValidation: {
        calculated: { home: 0, away: 0 },
        expected: { home: 0, away: 0 },
        difference: { home: 0, away: 0 },
      },
      disposalsValidation: {
        validPlayers: 0,
        invalidPlayers: 0,
        validationRate: 0,
      },
    },
  };

  try {
    console.log(`🔍 Validating match: ${matchUid}`);

    const [matchQuery, statsQuery, officialResultQuery] = await Promise.all([
      pool.query<{ matchUid: string; homeTeam: string; awayTeam: string }>(
        `SELECT "matchUid", "homeTeam", "awayTeam" FROM "AflMatch" WHERE "matchUid" = $1`,
        [matchUid]
      ),
      pool.query<StatRowRecord>(
        `SELECT "playerName", "team", "teamAbbr", "statsJson"
           FROM "PlayerMatchStat"
          WHERE "matchUid" = $1`,
        [matchUid]
      ),
      pool.query<{ homePoints: number | null; awayPoints: number | null }>(
        `SELECT "homePoints", "awayPoints"
           FROM "AflMatchResult"
          WHERE "matchUid" = $1 AND "supersededById" IS NULL
          LIMIT 1`,
        [matchUid]
      ),
    ]);

    if (matchQuery.rows.length === 0) {
      result.errors.push(`Match not found in AflMatch: ${matchUid}`);
      result.success = false;
      return result;
    }

    const matchData = matchQuery.rows[0];
    if (statsQuery.rows.length === 0) {
      result.errors.push(`No player statistics found in PlayerMatchStat for match: ${matchUid}`);
      result.success = false;
      return result;
    }

    result.stats.totalPlayers = statsQuery.rows.length;
    console.log(`📊 Found ${result.stats.totalPlayers} player records`);

    const teamStats: Record<string, { goals: number; behinds: number; players: StatRowRecord[] }> =
      {};
    let validDisposalsCount = 0;
    let invalidDisposalsCount = 0;

    for (const row of statsQuery.rows) {
      const stats = row.statsJson ?? {};
      const team = row.team || row.teamAbbr || 'Unknown';

      if (!teamStats[team]) {
        teamStats[team] = { goals: 0, behinds: 0, players: [] };
      }

      const goals = Number(stats.goals) || 0;
      const behinds = Number(stats.behinds) || 0;
      teamStats[team].goals += goals;
      teamStats[team].behinds += behinds;
      teamStats[team].players.push(row);

      const disposals = Number(stats.disposals) || 0;
      const kicks = Number(stats.kicks) || 0;
      const handballs = Number(stats.handballs) || 0;
      const calculatedDisposals = kicks + handballs;

      if (disposals > 0 && calculatedDisposals > 0) {
        const difference = Math.abs(disposals - calculatedDisposals);
        const tolerance = Math.max(1, Math.round(disposals * 0.05));

        if (difference <= tolerance) {
          validDisposalsCount++;
        } else {
          invalidDisposalsCount++;
          result.warnings.push(
            `Player ${row.playerName} (${team}): disposals=${disposals}, kicks+handballs=${calculatedDisposals}, diff=${difference}`
          );
        }
      }
    }

    const totalValidatedPlayers = validDisposalsCount + invalidDisposalsCount;
    result.stats.disposalsValidation = {
      validPlayers: validDisposalsCount,
      invalidPlayers: invalidDisposalsCount,
      validationRate: totalValidatedPlayers > 0 ? validDisposalsCount / totalValidatedPlayers : 0,
    };

    console.log(
      `⚖️  Disposals validation: ${validDisposalsCount}/${totalValidatedPlayers} players (${(result.stats.disposalsValidation.validationRate * 100).toFixed(1)}%)`
    );

    if (result.stats.disposalsValidation.validationRate < 0.95) {
      result.errors.push(
        `Disposals validation rate too low: ${(result.stats.disposalsValidation.validationRate * 100).toFixed(1)}% (required: ≥95%)`
      );
      result.success = false;
    }

    const teams = Object.keys(teamStats);
    if (teams.length !== 2) {
      result.warnings.push(`Expected 2 teams, found ${teams.length}: ${teams.join(', ')}`);
    }

    const homeTeam = teamStats[matchData.homeTeam] ? matchData.homeTeam : teams[0];
    const awayTeam = teamStats[matchData.awayTeam]
      ? matchData.awayTeam
      : teams.find((team) => team !== homeTeam);

    if (homeTeam && awayTeam) {
      const homeScore = teamStats[homeTeam].goals * 6 + teamStats[homeTeam].behinds;
      const awayScore = teamStats[awayTeam].goals * 6 + teamStats[awayTeam].behinds;

      result.stats.scoreValidation.calculated = { home: homeScore, away: awayScore };

      const official = officialResultQuery.rows[0];
      const hasExpectedScores =
        typeof official?.homePoints === 'number' && typeof official?.awayPoints === 'number';

      if (!hasExpectedScores) {
        result.warnings.push(
          'No official AflMatchResult row found for this match yet; skipping score diff check'
        );
      } else {
        const expectedHome = official.homePoints as number;
        const expectedAway = official.awayPoints as number;
        result.stats.scoreValidation.expected = { home: expectedHome, away: expectedAway };
        result.stats.scoreValidation.difference = {
          home: Math.abs(homeScore - expectedHome),
          away: Math.abs(awayScore - expectedAway),
        };

        console.log(`🏆 Score validation:`);
        console.log(
          `   ${homeTeam}: calculated=${homeScore}, expected=${expectedHome}, diff=${result.stats.scoreValidation.difference.home}`
        );
        console.log(
          `   ${awayTeam}: calculated=${awayScore}, expected=${expectedAway}, diff=${result.stats.scoreValidation.difference.away}`
        );

        const maxScoreDifference = 12;
        if (result.stats.scoreValidation.difference.home > maxScoreDifference) {
          result.errors.push(
            `Home team score mismatch: calculated=${homeScore}, expected=${expectedHome}, diff=${result.stats.scoreValidation.difference.home}`
          );
          result.success = false;
        }
        if (result.stats.scoreValidation.difference.away > maxScoreDifference) {
          result.errors.push(
            `Away team score mismatch: calculated=${awayScore}, expected=${expectedAway}, diff=${result.stats.scoreValidation.difference.away}`
          );
          result.success = false;
        }
      }
    }
  } catch (error) {
    result.errors.push(
      `Validation error: ${error instanceof Error ? error.message : 'Unknown error'}`
    );
    result.success = false;
  }

  return result;
}

async function runValidation(matchUids: string[]): Promise<void> {
  console.log(`🚀 Starting validation for ${matchUids.length} matches...`);

  const results: ValidationResult[] = [];
  let successCount = 0;

  try {
    for (const matchUid of matchUids) {
      const result = await validateMatch(matchUid);
      results.push(result);

      if (result.success) {
        console.log(`✅ ${matchUid}: PASSED`);
        successCount++;
      } else {
        console.log(`❌ ${matchUid}: FAILED`);
        result.errors.forEach((error) => console.log(`   Error: ${error}`));
      }

      if (result.warnings.length > 0) {
        console.log(`⚠️  ${matchUid}: ${result.warnings.length} warnings`);
        result.warnings.slice(0, 3).forEach((warning) => console.log(`   Warning: ${warning}`));
        if (result.warnings.length > 3) {
          console.log(`   ... and ${result.warnings.length - 3} more warnings`);
        }
      }
    }
  } finally {
    if (sharedPool) {
      await sharedPool.end().catch(() => undefined);
      sharedPool = null;
    }
  }

  console.log(`\n📋 Validation Summary:`);
  console.log(`   Total matches: ${results.length}`);
  console.log(`   Passed: ${successCount}`);
  console.log(`   Failed: ${results.length - successCount}`);

  if (successCount < results.length) {
    console.log(`\n❌ Validation failed: ${results.length - successCount} matches have issues`);
    process.exit(1);
  } else {
    console.log(`\n✅ All validations passed!`);
    process.exit(0);
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);

  if (args.length === 0) {
    console.log('Usage: node validateMatchData.js <matchUid1> [matchUid2] ...');
    console.log('Example: node validateMatchData.js 2025-R18-ADE-COL 2025-R18-GEE-HAW');
    process.exit(1);
  }

  await runValidation(args);
}

if (require.main === module) {
  main().catch((error) => {
    console.error('Fatal error:', error);
    process.exit(1);
  });
}

export { validateMatch, runValidation };
