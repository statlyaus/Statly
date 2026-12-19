import React, { useEffect, useId, useState } from 'react';
import { Line } from 'react-chartjs-2';
import {
  Chart as ChartJS,
  LineElement,
  PointElement,
  LinearScale,
  CategoryScale,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';
import { badgeStyles, tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import { disclosureSummary } from '@/components/ui/Disclosure';
import { formatStatlyZ } from './playerDetailHelpers';

ChartJS.register(LineElement, PointElement, LinearScale, CategoryScale, Tooltip, Legend, Filler);

type MatchData = {
  season?: number;
  round: number;
  totalValue: number | null;
  opposition: string;
  categories?: Record<string, number>;
};

type Props = {
  playerName: string;
  matchData: MatchData[];
  seasonGames?: number;
  hasAggregateStats?: boolean;
};

function withAlpha(color: string, alpha: number): string {
  const hex = color.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(hex)) {
    const r = Number.parseInt(hex.slice(1, 3), 16);
    const g = Number.parseInt(hex.slice(3, 5), 16);
    const b = Number.parseInt(hex.slice(5, 7), 16);
    return `rgb(${r} ${g} ${b} / ${alpha})`;
  }
  return 'transparent';
}

const PlayerChart: React.FC<Props> = ({
  playerName,
  matchData,
  seasonGames = 0,
  hasAggregateStats = false,
}) => {
  const titleId = useId();
  const [chartColors, setChartColors] = useState({
    primary: 'currentColor',
    fill: 'transparent',
    card: 'transparent',
  });

  useEffect(() => {
    const styles = window.getComputedStyle(document.documentElement);
    const primary = styles.getPropertyValue('--primary').trim() || 'currentColor';
    const card = styles.getPropertyValue('--card').trim() || 'transparent';
    setChartColors({
      primary,
      fill: withAlpha(primary, 0.12),
      card,
    });
  }, []);
  // Sort by round and create chart data
  const sortedMatches = [...matchData].sort(
    (a, b) => (a.season ?? 0) - (b.season ?? 0) || a.round - b.round
  );
  const seasons = Array.from(
    new Set(
      sortedMatches
        .map((match) => match.season)
        .filter((season): season is number => typeof season === 'number')
    )
  );
  const hasMultipleSeasons = seasons.length > 1;
  const seasonLabel =
    seasons.length === 0
      ? 'Season'
      : seasons.length === 1
        ? `${seasons[0]} season`
        : `${Math.min(...seasons)}-${Math.max(...seasons)}`;
  const getShortRoundLabel = (round: number) => (round > 0 ? `R${round}` : 'TBC');
  const getFullRoundLabel = (round: number) => (round > 0 ? `Round ${round}` : 'Round TBC');
  const labels = sortedMatches.map((match) => {
    const roundLabel = getShortRoundLabel(match.round);
    return hasMultipleSeasons && match.season
      ? `${String(match.season).slice(-2)} ${roundLabel}`
      : roundLabel;
  });
  const fullLabels = sortedMatches.map(
    (match) =>
      `${match.season ? `${match.season} ` : ''}${getFullRoundLabel(match.round)} vs ${match.opposition}`
  );
  const roundNames = sortedMatches.map(
    (match) =>
      `${hasMultipleSeasons && match.season ? `${match.season} ` : ''}${getFullRoundLabel(match.round)}`
  );
  const values = sortedMatches.map((match) => match.totalValue);
  const scoredValues = values.filter(
    (value): value is number => typeof value === 'number' && Number.isFinite(value)
  );
  const hasValueTrend = scoredValues.length > 0;
  const latestAt = values.reduce<number>(
    (lastIndex, value, index) =>
      typeof value === 'number' && Number.isFinite(value) ? index : lastIndex,
    -1
  );
  const bestValue = hasValueTrend ? Math.max(...scoredValues) : null;
  const bestAt = bestValue !== null ? values.indexOf(bestValue) : -1;
  const pointText = (at: number) => {
    if (at < 0) return '-';
    const opposition = sortedMatches[at]?.opposition;
    return `${formatStatlyZ(values[at] ?? null, 2)} in ${roundNames[at]}${opposition ? ` against ${opposition}` : ''}`;
  };
  const chartSummary = `${playerName}’s Statly Z over ${scoredValues.length} ${
    scoredValues.length === 1 ? 'round' : 'rounds'
  }. Latest ${pointText(latestAt)}. Best ${pointText(bestAt)}.`;
  const categoryAverages = [
    ['goals', 'Goals'],
    ['tackles', 'Tackles'],
    ['clearances', 'Clearances'],
    ['inside50s', 'Inside 50s'],
    ['marks', 'Marks'],
    ['disposals', 'Disposals'],
  ]
    .map(([key, label]) => {
      const categoryValues = sortedMatches
        .map((match) => match.categories?.[key])
        .filter((value): value is number => typeof value === 'number' && Number.isFinite(value));
      const average =
        categoryValues.length > 0
          ? categoryValues.reduce((sum, value) => sum + value, 0) / categoryValues.length
          : null;
      return { key, label, average };
    })
    .filter((category) => category.average !== null);

  return (
    <section className="border border-border bg-card p-4" aria-labelledby={titleId}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 id={titleId} className="text-lg font-semibold text-card-foreground">
            Recent performance
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {playerName} — Statly Z by round (0.00 is league average)
          </p>
        </div>
        <span className={`w-fit ${badgeStyles({ caps: false })}`}>{seasonLabel}</span>
      </div>

      <div className="mt-4 h-56">
        {sortedMatches.length > 0 && hasValueTrend ? (
          <Line
            aria-label={chartSummary}
            fallbackContent={<p>{chartSummary}</p>}
            data={{
              labels,
              datasets: [
                {
                  label: 'Statly Z',
                  data: values,
                  borderColor: chartColors.primary,
                  backgroundColor: chartColors.fill,
                  fill: true,
                  tension: 0,
                  pointBackgroundColor: chartColors.primary,
                  pointBorderColor: chartColors.card,
                  pointBorderWidth: 2,
                  pointRadius: 4,
                },
              ],
            }}
            options={{
              responsive: true,
              maintainAspectRatio: false,
              animation: false,
              plugins: {
                legend: {
                  display: false,
                },
                tooltip: {
                  callbacks: {
                    title: (context) => fullLabels[context[0].dataIndex] ?? context[0].label,
                    label: (context) => `Statly Z: ${formatStatlyZ(context.parsed.y, 2)}`,
                  },
                },
              },
              scales: {
                y: {
                  grid: {
                    color: 'rgba(148, 163, 184, 0.25)',
                  },
                  title: {
                    display: true,
                    text: 'Statly Z',
                  },
                  ticks: {
                    maxTicksLimit: 5,
                  },
                },
                x: {
                  grid: {
                    display: false,
                  },
                  ticks: {
                    autoSkip: true,
                    maxRotation: 0,
                    maxTicksLimit: 8,
                  },
                  title: {
                    display: true,
                    text: hasMultipleSeasons ? 'Season / Round' : 'Round',
                  },
                },
              },
              interaction: {
                intersect: false,
                mode: 'index' as const,
              },
            }}
          />
        ) : (
          <div className="flex h-full items-center justify-center p-5 text-center">
            <div>
              <h3 className="text-base font-semibold text-card-foreground">
                {hasAggregateStats ? 'Season profile available' : 'No performance data yet'}
              </h3>
              <p className="mt-2 max-w-sm text-sm text-muted-foreground">
                {hasAggregateStats
                  ? `${playerName} has aggregate season data${
                      seasonGames > 0 ? ` across ${seasonGames} games` : ''
                    }, but round-by-round value history is not available yet.`
                  : 'Category data will appear here once round-by-round logs are available.'}
              </p>
            </div>
          </div>
        )}
      </div>

      {sortedMatches.length > 0 && hasValueTrend && (
        <details className="mt-3">
          <summary className={cn(disclosureSummary, 'text-sm text-muted-foreground')}>
            Show the values
          </summary>
          <table className={cn(tableStyles.compactTable, 'mt-2 text-sm tabular-nums')}>
            <caption className="sr-only">{`${playerName}’s Statly Z in each round`}</caption>
            <thead>
              <tr className={tableStyles.headRow}>
                <th scope="col" className={tableStyles.compactTh}>
                  Round
                </th>
                <th scope="col" className={tableStyles.compactTh}>
                  Opponent
                </th>
                <th scope="col" className={cn(tableStyles.compactTh, tableStyles.number)}>
                  Statly Z
                </th>
              </tr>
            </thead>
            <tbody>
              {sortedMatches.map((match, at) => (
                <tr key={`${match.season ?? ''}-${match.round}-${at}`} className={tableStyles.row}>
                  <th scope="row" className={cn(tableStyles.compactTd, 'font-normal')}>
                    {roundNames[at]}
                  </th>
                  <td className={tableStyles.compactTd}>{match.opposition}</td>
                  <td className={cn(tableStyles.compactTd, tableStyles.number)}>
                    {formatStatlyZ(match.totalValue, 2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}

      {sortedMatches.length > 0 && (
        <div className="mt-5 grid grid-cols-2 gap-3 border-t border-border pt-4 text-sm md:grid-cols-4">
          {hasValueTrend && (
            <>
              <div>
                <div className="text-muted-foreground">Average Statly Z</div>
                <div className="font-semibold text-card-foreground">
                  {formatStatlyZ(scoredValues.reduce((a, b) => a + b, 0) / scoredValues.length, 2)}
                </div>
              </div>
              <div>
                <div className="text-muted-foreground">Best Statly Z</div>
                <div className="font-semibold text-card-foreground">
                  {formatStatlyZ(bestValue, 2)}
                </div>
              </div>
            </>
          )}
          {categoryAverages.slice(0, 3).map((category) => (
            <div key={category.key}>
              <div className="text-muted-foreground">{category.label} a game</div>
              <div className="font-semibold text-card-foreground">
                {category.average?.toFixed((category.average ?? 0) < 10 ? 1 : 0)}
              </div>
            </div>
          ))}
          <div>
            <div className="text-muted-foreground">Match logs</div>
            <div className="font-semibold text-card-foreground">{sortedMatches.length}</div>
          </div>
        </div>
      )}
    </section>
  );
};

export default PlayerChart;
