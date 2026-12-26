import { matchHref, matchUidFromSlug } from '@/components/aflFixture/fixtureLinks';
import { aflCalendarFile, calendarResponse } from '@/lib/aflCalendarFile';
import { logger } from '@/lib/logger';
import { STATLY_PUBLIC_ORIGIN } from '@/lib/statlyOrigins';
import { loadMatchPage } from '@/server/aflFixture/loadMatch';

export const dynamic = 'force-dynamic';

/** One match as a calendar event. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ match: string }> }
): Promise<Response> {
  const { match: slug } = await params;
  const matchUid = matchUidFromSlug(slug);
  try {
    const view = matchUid === null ? null : await loadMatchPage(matchUid);
    if (!view?.timesSet) return new Response('No such match', { status: 404 });
    const { match } = view;
    const event = {
      ...match,
      startTimeUtc: new Date(match.startTimeUtc),
      lastUpdatedAt: new Date(),
      url: `${STATLY_PUBLIC_ORIGIN}${matchHref(match.matchUid)}`,
    };
    return calendarResponse(slug, aflCalendarFile('AFL match', [event]));
  } catch (error) {
    logger.error('An AFL match calendar could not be read', error as Error);
    return new Response('The calendar is unavailable', { status: 503 });
  }
}
