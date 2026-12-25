import { randomInt } from 'node:crypto';

import type { PrismaClient } from '@prisma/client';

import { LEAGUE_CONSTRAINTS } from '@/types/leagues';

const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateInviteCode(): string {
  let code = '';
  for (let i = 0; i < LEAGUE_CONSTRAINTS.code.length; i += 1) {
    code += INVITE_ALPHABET[randomInt(0, INVITE_ALPHABET.length)];
  }
  return code;
}

/**
 * Gives the league a new invite code, so the old code and link stop working. The caller has already
 * authorized the change. A clash is looked up before the write, because inside a transaction a unique
 * violation would abort everything else the transaction did.
 */
export async function rotateLeagueInviteCode(
  client: { league: Pick<PrismaClient['league'], 'findUnique' | 'update'> },
  leagueId: string
): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const inviteCode = generateInviteCode();
    const clash = await client.league.findUnique({ where: { inviteCode }, select: { id: true } });
    if (clash) continue;
    await client.league.update({ where: { id: leagueId }, data: { inviteCode } });
    return inviteCode;
  }
  throw new Error('Could not reserve a unique league invite code');
}
