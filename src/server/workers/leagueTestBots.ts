import { pathToFileURL } from 'node:url';

import type { PrismaClient } from '@prisma/client';

import { prisma as defaultPrisma } from '@/lib/prisma';
import { joinLeague } from '@/server/leagues/memberCommands';

/**
 * Fills a test league with bots so a draft can be rehearsed on the live site, and deletes that league
 * afterwards. A bot is an ordinary member whose user has no Firebase account, so nobody can sign in as
 * it and the draft clock makes its picks.
 *
 * Operators run this as a one-off Cloud Run job on the draft worker's image; no route reaches it. See
 * docs/runbooks/postgresql-cutover.md, "Rehearse a draft with test bots".
 */

/** Only a league whose name starts with this can take bots or be deleted here. */
export const TEST_LEAGUE_PREFIX = 'TEST ';

const BOT_USER_PREFIX = 'test-bot-';

/** Firebase ids are letters and digits only, so a bot never shares an id with a real account. */
const botUserId = (leagueId: string, number: number) => `${BOT_USER_PREFIX}${leagueId}-${number}`;

/** The league, or an error when it is not a test league that only its owner and bots ever joined. */
async function loadTestLeague(client: Pick<PrismaClient, 'league'>, leagueId: string) {
  const league = await client.league.findUnique({
    where: { id: leagueId },
    select: {
      name: true,
      ownerId: true,
      settingsId: true,
      members: { select: { userId: true } },
    },
  });
  if (!league) throw new Error('No league has that id.');
  if (!league.name.startsWith(TEST_LEAGUE_PREFIX)) {
    throw new Error(`Refused: the league's name does not start with "${TEST_LEAGUE_PREFIX}".`);
  }
  const others = league.members.filter(({ userId }) => userId !== league.ownerId);
  if (others.some(({ userId }) => !userId.startsWith(BOT_USER_PREFIX))) {
    throw new Error('Refused: someone other than the owner and test bots has joined this league.');
  }
  return { ...league, bots: others.length };
}

/** Tops the league up to `count` bots, so running it twice adds nobody twice. Returns their teams. */
export async function addTestBots(
  leagueId: string,
  count: number,
  client: PrismaClient = defaultPrisma
): Promise<string[]> {
  if (!Number.isInteger(count) || count < 1)
    throw new Error('The number of bots must be 1 or more.');
  await loadTestLeague(client, leagueId);

  const teams: string[] = [];
  for (let number = 1; number <= count; number += 1) {
    const teamName = `Test Bot ${number}`;
    const result = await joinLeague(
      { leagueId, userId: botUserId(leagueId, number), teamName },
      client
    );
    if (!result.ok && result.code !== 'already-member') {
      throw new Error(`${teamName} could not join: ${result.message}`);
    }
    teams.push(teamName);
  }
  return teams;
}

/**
 * Permanently deletes a test league, everything in it and its bots. Refuses a
 * league that never had a bot or that another coach has ever joined, so a real league with a test-like
 * name survives.
 */
export async function deleteTestLeague(
  leagueId: string,
  client: PrismaClient = defaultPrisma
): Promise<{ name: string; bots: number }> {
  return client.$transaction(async (tx) => {
    // The same lock a join takes, so nobody joins between the check and the delete.
    await tx.$executeRaw`UPDATE "League" SET "ownerId" = "ownerId" WHERE "id" = ${leagueId}`;
    const league = await loadTestLeague(tx, leagueId);
    if (league.bots === 0) throw new Error('Refused: this league has never had a test bot.');

    // Trade rows hold their members with onDelete: Restrict, so they go before the league's cascade.
    await tx.leagueTradeThread.deleteMany({ where: { leagueId } });
    await tx.league.delete({ where: { id: leagueId } });
    await tx.leagueSettings.delete({ where: { id: league.settingsId } });
    const { count } = await tx.user.deleteMany({
      where: { id: { startsWith: `${BOT_USER_PREFIX}${leagueId}-` } },
    });
    return { name: league.name, bots: count };
  });
}

async function main([command, leagueId, count]: string[]): Promise<void> {
  if (command === 'add' && leagueId) {
    const teams = await addTestBots(leagueId, Number(count));
    console.log(`In the league: ${teams.join(', ')}.`);
  } else if (command === 'delete' && leagueId) {
    const { name, bots } = await deleteTestLeague(leagueId);
    console.log(`Deleted "${name}" and ${bots} test bots.`);
  } else {
    throw new Error('Usage: leagueTestBots.ts add <leagueId> <count> | delete <leagueId>');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2))
    .catch((error: unknown) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    })
    .finally(() => defaultPrisma.$disconnect());
}
