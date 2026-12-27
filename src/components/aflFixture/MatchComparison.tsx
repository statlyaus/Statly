import type { ReactElement } from 'react';

import { formatLadderRecord } from '@/components/tipping/tippingFormat';
import { ClubSquare } from '@/components/ui/ClubSquare';
import { compactStat } from '@/components/aflFixture/matchFigures';
import { cn } from '@/lib/utils';
import type { MatchPageView } from '@/server/aflFixture/loadMatch';
import type { MatchStats, StatLeader } from '@/lib/aflMatchStats';

interface Figure {
  readonly label: string;
  readonly home: string;
  readonly away: string;
  /** Which side has the better figure, drawn heavier. */
  readonly better: 'home' | 'away' | null;
  /** The home side's part of the two together, from 0 to 1, where a bar says something. */
  readonly homeShare?: number;
}

/** Two clubs' figures either side of what they measure. */
function Comparison({
  home,
  away,
  figures,
}: {
  readonly home: string;
  readonly away: string;
  readonly figures: readonly Figure[];
}): ReactElement {
  const cell = 'py-2.5 font-display text-lg tabular-nums';
  return (
    <table className="w-full table-fixed border-collapse">
      <thead>
        <tr className="border-b-[1.5px] border-foreground font-display text-sm font-bold">
          <th scope="col" className="w-20 pb-2 text-left sm:w-28">
            <ClubSquare club={home} />
          </th>
          <td />
          <th scope="col" className="w-20 pb-2 text-right sm:w-28">
            <ClubSquare club={away} />
          </th>
        </tr>
      </thead>
      <tbody>
        {figures.map(({ label, home: left, away: right, better, homeShare }) => (
          <tr key={label} className="border-b border-border last:border-b-0">
            <td className={cn(cell, better === 'home' ? 'font-extrabold' : 'font-medium')}>
              {left}
            </td>
            <th scope="row" className="px-2 py-2.5 font-sans text-sm font-normal">
              <span className="block text-center text-muted-foreground">{label}</span>
              {homeShare !== undefined ? (
                <span aria-hidden="true" className="mt-1.5 flex h-1.5 gap-0.5">
                  <span className="bg-primary" style={{ width: `${homeShare * 100}%` }} />
                  <span className="flex-1 bg-foreground" />
                </span>
              ) : null}
            </th>
            <td
              className={cn(
                cell,
                'text-right',
                better === 'away' ? 'font-extrabold' : 'font-medium'
              )}
            >
              {right}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const betterOf = (home: number, away: number, lowerWins = false): Figure['better'] =>
  home === away ? null : home > away !== lowerWins ? 'home' : 'away';

/** How the clubs stood before the match. Null when either has no ladder place yet. */
export function LadderComparison({ view }: { readonly view: MatchPageView }): ReactElement | null {
  const { standing: home } = view.home;
  const { standing: away } = view.away;
  if (!home || !away) return null;
  const average = (points: number, played: number) => (played > 0 ? points / played : 0);
  const scored = [average(home.pointsFor, home.played), average(away.pointsFor, away.played)];
  const conceded = [
    average(home.pointsAgainst, home.played),
    average(away.pointsAgainst, away.played),
  ];
  return (
    <Comparison
      home={view.home.club}
      away={view.away.club}
      figures={[
        {
          label: 'Ladder position',
          home: String(home.rank),
          away: String(away.rank),
          better: betterOf(home.rank, away.rank, true),
        },
        {
          label: home.draws + away.draws > 0 ? 'Won, lost, drawn' : 'Won and lost',
          home: formatLadderRecord(home),
          away: formatLadderRecord(away),
          better: betterOf(home.premiershipPoints, away.premiershipPoints),
        },
        {
          label: 'Percentage',
          home: home.percentage.toFixed(1),
          away: away.percentage.toFixed(1),
          better: betterOf(home.percentage, away.percentage),
        },
        {
          label: 'Points scored a match',
          home: scored[0].toFixed(1),
          away: scored[1].toFixed(1),
          better: betterOf(scored[0], scored[1]),
        },
        {
          label: 'Points conceded a match',
          home: conceded[0].toFixed(1),
          away: conceded[1].toFixed(1),
          better: betterOf(conceded[0], conceded[1], true),
        },
      ]}
    />
  );
}

export function TeamStatComparison({
  home,
  away,
  stats,
}: {
  readonly home: string;
  readonly away: string;
  readonly stats: MatchStats;
}): ReactElement {
  return (
    <Comparison
      home={home}
      away={away}
      figures={stats.teams.map((stat) => ({
        label: stat.label,
        home: compactStat(stat.home),
        away: compactStat(stat.away),
        better: betterOf(stat.home, stat.away),
        homeShare: stat.home + stat.away > 0 ? stat.home / (stat.home + stat.away) : 0.5,
      }))}
    />
  );
}

/** A long tie, such as six players on two goals, names nobody: the figure is what matters. */
const MOST_NAMED = 3;

/** The best figure in each stat and who had it. */
export function StatLeaders({ leaders }: { readonly leaders: readonly StatLeader[] }) {
  return (
    <dl className="divide-y divide-border border-t-[1.5px] border-foreground">
      {leaders.map(({ label, value, players }) => (
        <div key={label} className="grid grid-cols-[3rem_minmax(0,1fr)] items-center gap-3 py-2.5">
          <dt className="order-2 min-w-0">
            <span className="block font-sans text-xs text-muted-foreground">{label}</span>
            <span className="flex flex-wrap gap-x-4 gap-y-1 font-display text-sm font-bold text-foreground">
              {players.length > MOST_NAMED
                ? `${players.length} players`
                : players.map((player) => (
                    <span key={player.name} className="inline-flex items-center gap-2">
                      {player.name} <ClubSquare club={player.teamAbbr} />
                    </span>
                  ))}
            </span>
          </dt>
          <dd className="order-1 font-display text-2xl font-extrabold tabular-nums text-foreground">
            {compactStat(value)}
          </dd>
        </div>
      ))}
    </dl>
  );
}
