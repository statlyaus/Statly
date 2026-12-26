import { matchHref } from '@/components/aflFixture/fixtureLinks';
import { aflCalendarFile, calendarResponse } from '@/lib/aflCalendarFile';
import { logger } from '@/lib/logger';
import { STATLY_PUBLIC_ORIGIN } from '@/lib/statlyOrigins';
import { loadClubSeason } from '@/server/aflFixture/loadMatch';

export const dynamic = 'force-dynamic';

/**
 * A club's season as a calendar to subscribe to. A match with no time yet is left out until it has
 * one. A failed read answers 503, so a calendar app keeps the matches it has.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ club: string }> }
): Promise<Response> {
  const { club: slug } = await params;
  try {
    const view = await loadClubSeason(slug);
    if (!view) return new Response('No such club', { status: 404 });
    const matches = view.matches
      .filter((match) => match.timesSet)
      .map((match) => ({
        ...match,
        startTimeUtc: new Date(match.startTimeUtc),
        url: `${STATLY_PUBLIC_ORIGIN}${matchHref(match.matchUid)}`,
      }));
    return calendarResponse(slug, aflCalendarFile(`${view.club} matches`, matches));
  } catch (error) {
    logger.error('An AFL club calendar could not be read', error as Error);
    return new Response('The calendar is unavailable', { status: 503 });
  }
}
