import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache, type ReactElement } from 'react';

import { publicPageMetadata } from '@/app/siteMetadata';
import { CalendarLinks } from '@/components/aflFixture/CalendarLinks';
import { ClubGuernsey } from '@/components/aflFixture/ClubGuernsey';
import { ClubSeasonList } from '@/components/aflFixture/ClubSeasonList';
import { YourClubButton } from '@/components/aflFixture/YourClubButton';
import { ZoneNote } from '@/components/aflFixture/ZoneNote';
import { logger } from '@/lib/logger';
import { loadClubSeason } from '@/server/aflFixture/loadMatch';

import { FixtureShell, FixtureUnavailable } from '../../FixtureShell';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ club: string }> };

/** Undefined when it could not be read, null when there is no such club. */
const readClub = cache((slug: string) =>
  loadClubSeason(slug).catch((error: unknown) => {
    logger.error('An AFL club fixture could not be read', error as Error);
    return undefined;
  })
);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { club: slug } = await params;
  const view = await readClub(slug);
  if (!view) return { title: 'AFL club fixture | Statly' };
  return publicPageMetadata({
    title: `${view.club} fixture ${view.season} | Statly`,
    description: `Every ${view.club} match in ${view.season}, with start times, venues and results, and a calendar to subscribe to.`,
    path: `/fixture/clubs/${slug}`,
  });
}

export default async function ClubFixturePage({ params }: Props): Promise<ReactElement> {
  const { club: slug } = await params;
  const view = await readClub(slug);
  if (view === undefined) return <FixtureUnavailable what="Fixture" />;
  if (view === null) notFound();
  const unset = view.matches.filter((match) => !match.timesSet).length;
  return (
    <FixtureShell>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="heading-page flex items-center gap-4">
          <ClubGuernsey club={view.club} className="w-14 sm:w-16" />
          <span>
            {view.club} {view.season}
          </span>
        </h1>
        <YourClubButton club={view.club} />
      </div>
      <div className="space-y-3">
        <CalendarLinks path={`/fixture/clubs/${slug}/calendar.ics`} />
        <p className="max-w-prose font-sans text-sm text-muted-foreground">
          Matches move in your calendar when the fixture changes.
          {unset > 0 ? ` The ${unset} without a time join it once the AFL sets one.` : ''}
        </p>
      </div>
      <section aria-labelledby="season-matches" className="space-y-3">
        <div className="flex items-end justify-between gap-4">
          <h2 id="season-matches" className="heading-card">
            Matches
          </h2>
          <p className="font-sans text-sm text-muted-foreground">
            <ZoneNote />
          </p>
        </div>
        <ClubSeasonList club={view.club} matches={view.matches} />
      </section>
    </FixtureShell>
  );
}
