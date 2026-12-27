import type { ReactElement } from 'react';

import { ScoreStrip } from '@/components/aflFixture/ScoreStrip';
import { logger } from '@/lib/logger';
import { isTradesOnlyMode } from '@/lib/tradesOnlyMode';
import { loadUpcomingFixture, type UpcomingFixture } from '@/server/aflFixture/loadFixture';

import { HomeOnlyStrip } from './HomeOnlyStrip';

export const dynamic = 'force-dynamic';

const FIXTURE_WAIT_MS = 3_000;

/** The home page never waits long for the fixture, or fails without it. */
async function readUpcomingFixture(): Promise<UpcomingFixture | null> {
  if (isTradesOnlyMode({ STATLY_TRADES_ONLY: process.env.STATLY_TRADES_ONLY })) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooSlow = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timed out')), FIXTURE_WAIT_MS);
  });
  try {
    return await Promise.race([loadUpcomingFixture(), tooSlow]);
  } catch (error) {
    logger.error('The home page fixture could not be read', error as Error);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** AFL games strip rendered above the public cobalt nav on Statly home (`/`). */
export default async function HomeTopStrip(): Promise<ReactElement | null> {
  const fixture = await readUpcomingFixture();
  return fixture ? (
    <HomeOnlyStrip>
      <ScoreStrip fixture={fixture} />
    </HomeOnlyStrip>
  ) : null;
}
