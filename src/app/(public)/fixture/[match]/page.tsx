import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache, type ReactElement, type ReactNode } from 'react';

import { publicPageMetadata } from '@/app/siteMetadata';
import { matchUidFromSlug } from '@/components/aflFixture/fixtureLinks';
import {
  LadderComparison,
  StatLeaders,
  TeamStatComparison,
} from '@/components/aflFixture/MatchComparison';
import { MatchScoreboard } from '@/components/aflFixture/MatchScoreboard';
import { PastMatchList } from '@/components/aflFixture/PastMatchList';
import { matchRoundName, roundName } from '@/components/aflFixture/roundNames';
import { textLinkStyles } from '@/components/ui/controlStyles';
import { venueLabel } from '@/lib/aflFixtureView';
import { logger } from '@/lib/logger';
import { cn } from '@/lib/utils';
import { loadMatchPage, type MatchPageView } from '@/server/aflFixture/loadMatch';

import { FixtureShell, FixtureUnavailable } from '../FixtureShell';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ match: string }> };

/** Undefined when it could not be read, null when there is no such match. */
const readMatch = cache(async (slug: string) => {
  const matchUid = matchUidFromSlug(slug);
  if (matchUid === null) return null;
  return loadMatchPage(matchUid).catch((error: unknown) => {
    logger.error('An AFL match could not be read', error as Error);
    return undefined;
  });
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { match: slug } = await params;
  const view = await readMatch(slug);
  if (!view) return { title: 'AFL match | Statly' };
  const { homeTeam, awayTeam, venue } = view.match;
  const teams = `${homeTeam} v ${awayTeam}`;
  return publicPageMetadata({
    title: `${teams}, ${matchRoundName(view)} ${view.season} | Statly`,
    description: `${teams} at ${venueLabel(venue)}: start time, live score, ladder positions, form and recent meetings.`,
    path: `/fixture/${slug}`,
  });
}

function Section({
  id,
  title,
  children,
}: {
  readonly id: string;
  readonly title: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <section aria-labelledby={id} className="min-w-0 space-y-4">
      <h2 id={id} className="heading-section">
        {title}
      </h2>
      {children}
    </section>
  );
}

function MatchDetails({ view }: { readonly view: MatchPageView }): ReactElement {
  const { home, away, meetings } = view;
  const { homeTeam } = view.match;
  const ladderSeason = home.standing?.ladderSeason;
  return (
    <>
      <div className="grid gap-x-16 gap-y-10 lg:grid-cols-2">
        {home.standing && away.standing ? (
          <Section
            id="season-so-far"
            title={
              ladderSeason === view.season
                ? `${view.season} before this match`
                : `${ladderSeason} home-and-away season`
            }
          >
            <LadderComparison view={view} />
          </Section>
        ) : null}
        {meetings.length > 0 ? (
          <Section id="meetings" title="Recent meetings">
            <PastMatchList club={homeTeam} matches={meetings} meetings />
          </Section>
        ) : null}
      </div>
      {home.recent.length > 0 || away.recent.length > 0 ? (
        <Section id="form" title="Form before this match">
          <div className="grid gap-x-16 gap-y-8 lg:grid-cols-2">
            {[home, away].map(({ club, recent }) => (
              <div key={club}>
                <h3 className="heading-card border-b-[1.5px] border-foreground pb-2">{club}</h3>
                <PastMatchList club={club} matches={recent} />
              </div>
            ))}
          </div>
        </Section>
      ) : null}
    </>
  );
}

export default async function MatchPage({ params }: Props): Promise<ReactElement> {
  const { match: slug } = await params;
  const view = await readMatch(slug);
  if (view === undefined) return <FixtureUnavailable what="Match" />;
  if (view === null) notFound();
  const { match, stats } = view;
  return (
    <FixtureShell>
      <div className="flex min-h-11 items-center font-display text-base">
        {/* The scoreboard draws both names, so the heading is for screen readers and search. */}
        <h1 className="sr-only">
          {match.homeTeam} v {match.awayTeam}
        </h1>
        {view.season === view.currentSeason ? (
          <Link
            href={`/fixture?round=${view.round}`}
            className={cn(textLinkStyles, 'inline-flex min-h-11 items-center gap-2')}
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            {roundName(view)}
          </Link>
        ) : (
          <p className="font-semibold">
            {matchRoundName(view)}, {view.season}
          </p>
        )}
      </div>
      <MatchScoreboard
        match={match}
        round={view.round}
        timesSet={view.timesSet}
        timeline={view.timeline}
        afterMatch={
          stats && match.score ? (
            <div className="grid gap-x-16 gap-y-10 pt-4 lg:grid-cols-2">
              <Section id="team-stats" title="Team stats">
                <TeamStatComparison home={match.homeTeam} away={match.awayTeam} stats={stats} />
              </Section>
              <Section id="best-on-ground" title="Match leaders">
                <StatLeaders leaders={stats.leaders} />
              </Section>
            </div>
          ) : null
        }
      />
      <div className="space-y-10 pt-4">
        <MatchDetails view={view} />
      </div>
    </FixtureShell>
  );
}
