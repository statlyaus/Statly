/**
 * Links the AFL API's player ids to Statly players, for live stats (docs/runbooks/player-identity.md,
 * "AFL live stats identity").
 *
 *   --season <year>   print the links that season's finished matches prove; writes nothing. Reads each
 *                     match it needs once from the AFL, a second apart
 *   --apply <file>    write the links in a printed plan, once someone has read it
 *
 * Add --production to target production; without it the database must be a disposable
 * statly_verify_player_* database, as for the Footywire links.
 */
import { promises as fs } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

import { PrismaClient } from '@prisma/client';

import { applyAflIdentityLinks, planAflIdentityLinks } from '@/server/players/aflIdentity';
import {
  validateDisposablePlayerIdentityDatabase,
  validateProductionPlayerIdentityDatabase,
} from '@/server/players/playerIdentityConsolidationCli';

import { createAflApi, findListedMatch, readPlayerLines, type ListedMatch } from '../etl/liveStats';

async function main() {
  const argv = process.argv.slice(2);
  const valueOf = (flag: string) =>
    argv.includes(flag) ? argv[argv.indexOf(flag) + 1] : undefined;
  const planFile = valueOf('--apply');
  const season = Number(valueOf('--season'));
  if (Boolean(planFile) === Number.isInteger(season)) {
    throw new Error(
      'Use either --season <year> or --apply <file>, and --production for production'
    );
  }
  const url = argv.includes('--production')
    ? validateProductionPlayerIdentityDatabase({
        databaseUrl: process.env.DATABASE_URL ?? '',
        expectedUrl: process.env.STATLY_PLAYER_IDENTITY_PRODUCTION_DB ?? '',
        requireBackup: false,
      })
    : validateDisposablePlayerIdentityDatabase({
        databaseUrl: process.env.DATABASE_URL ?? '',
        expectedUrl: process.env.STATLY_VERIFY_DB ?? '',
      });
  const prisma = new PrismaClient({ datasources: { db: { url } } });

  const api = createAflApi();
  let listed: ListedMatch[] | undefined;
  try {
    if (planFile) {
      const reviewed = JSON.parse(await fs.readFile(planFile, 'utf8')) as unknown;
      console.log(`Wrote ${await applyAflIdentityLinks(prisma, reviewed, new Date())} links.`);
      return;
    }
    const plan = await planAflIdentityLinks(prisma, season, async (match) => {
      listed ??= await api.listMatches(Date.UTC(season, 0, 3), Date.UTC(season, 11, 29));
      const found = findListedMatch(match, listed);
      if (!found) throw new Error('the AFL does not list this match');
      await sleep(1_000);
      const body = await api.playerStats(found.id);
      if (body === null) throw new Error('the AFL has no stats for this match');
      return readPlayerLines(body, [match.homeTeam, match.awayTeam]);
    });
    console.log(JSON.stringify(plan, null, 2));
    console.error(
      `Read ${plan.matchesRead} matches: ${plan.create.length} links to write, ` +
        `${plan.conflicts.length} conflicts, ${plan.unpaired.length} players unproven. ` +
        'Read them before using --apply.'
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
