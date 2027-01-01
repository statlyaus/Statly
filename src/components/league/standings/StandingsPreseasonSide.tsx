import {
  DetailRow,
  formatLeagueScoringModeLabel,
} from '@/components/league/overview/OverviewCards';
import { formatLeagueDateTime } from '@/components/league/overview/overviewSnapshot';
import { ShareButton } from '@/components/ui/ShareButton';
import { leagueJoinUrl } from '@/lib/statlyOrigins';
import { cn } from '@/lib/utils';
import type { League } from '@/types/leagues';

import { openSpotsOf, type StandingsData } from './standingsFormat';

/** Beside the ladder before the season: how to fill the places left, and when the league drafts. */
export function StandingsPreseasonSide({
  data,
  league,
}: {
  data: StandingsData;
  league: League;
}): React.JSX.Element {
  const spots = openSpotsOf(data);
  const places = data.teams.length + spots.length;
  return (
    <div className="grid items-start gap-6 md:grid-cols-2 xl:grid-cols-1">
      {spots.length > 0 ? (
        <section
          aria-labelledby="standings-places-heading"
          className="rounded-cut-float border border-border bg-card p-5"
        >
          <h3 id="standings-places-heading" className="heading-card text-foreground">
            {spots.length} {spots.length === 1 ? 'place' : 'places'} left
          </h3>
          <span aria-hidden="true" className="mt-3 flex h-2 gap-0.5">
            {Array.from({ length: places }, (_, index) => (
              <span
                key={index}
                className={cn('flex-1', index < data.teams.length ? 'bg-primary' : 'bg-muted')}
              />
            ))}
          </span>
          <p className="mt-4 text-sm text-muted-foreground">
            Invite code{' '}
            <span className="select-all font-semibold text-foreground">{league.code}</span>
          </p>
          <ShareButton
            title={`Join ${league.name} on Statly`}
            text={`Join ${league.name} on Statly with invite code ${league.code}.`}
            url={leagueJoinUrl(league.code)}
            label="Share invite"
            variant="primary"
            className="mt-3 items-stretch"
          />
        </section>
      ) : null}
      <section
        aria-labelledby="standings-season-heading"
        className="rounded-cut-float border border-border bg-card"
      >
        <h3
          id="standings-season-heading"
          className="heading-card border-b border-border px-4 py-3 text-foreground"
        >
          Season
        </h3>
        <dl className="divide-y divide-border text-sm">
          <DetailRow label="Draft">
            {formatLeagueDateTime(league.draftDate, league.timeZone) ?? 'Not scheduled'}
          </DetailRow>
          <DetailRow label="Regular season">{data.regularSeasonRounds} rounds</DetailRow>
          <DetailRow label="Scoring">
            {formatLeagueScoringModeLabel(data.scoringMode ?? league.scoringMode)}
          </DetailRow>
        </dl>
      </section>
    </div>
  );
}
