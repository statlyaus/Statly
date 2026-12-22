import type { Prisma } from '@prisma/client';
import { z } from 'zod';

const seedingPayload = z.object({ seeds: z.array(z.string()) });

/**
 * The finals seeds of one fixture, best first, as fixed when its regular season first ended. They are
 * in the first `FINALS_RESEEDED` audit row (finalsService.ts). A league never reuses a fixture version,
 * so the version names one season. Null when the bracket was never seeded or the row cannot be read.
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
  const payload = seedingPayload.safeParse(firstSeeding?.payloadJson);
  return payload.success ? payload.data.seeds : null;
}
