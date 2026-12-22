import type { Prisma } from '@prisma/client';
import { z } from 'zod';

const seedingPayload = z.object({ seeds: z.unknown() });
const seedList = z.array(z.string().min(1));

/**
 * The finals seeds of one fixture, best first, as fixed when its regular season first ended. They are
 * in the first `FINALS_RESEEDED` audit row (finalsService.ts). A league never reuses a fixture version,
 * so the version names one season. Null when no seeds were recorded. Empty when they were but cannot be
 * read, so the bracket stays as it is instead of being seeded again from the current ladder.
 */
export async function loadFrozenFinalsSeeds(
  client: Pick<Prisma.TransactionClient, 'leagueCompetitionAudit'>,
  leagueId: string,
  fixtureVersion: number
): Promise<string[] | null> {
  const firstSeeding = await client.leagueCompetitionAudit.findFirst({
    where: {
      leagueId,
      eventType: 'FINALS_RESEEDED',
      payloadJson: { path: ['fixtureVersion'], equals: fixtureVersion },
    },
    orderBy: { createdAt: 'asc' },
    select: { payloadJson: true },
  });
  const recorded = seedingPayload.safeParse(firstSeeding?.payloadJson).data?.seeds;
  return recorded == null ? null : (seedList.safeParse(recorded).data ?? []);
}
