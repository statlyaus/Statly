'use client';

import { useId } from 'react';
import type { Player } from '@/types/players';
import type { MatchLog } from '@/types/matchLogs';
import { alertStyles, badgeStyles } from '@/components/ui/controlStyles';
import {
  average,
  averageMatchCategory,
  buildCoverageLabel,
  buildTrendLabel,
  categoryProfile,
  formatNumber,
  getInjuryLabel,
  hasAggregateStats,
  readMatchStatlyValue,
  readPlayerStatlyValue,
} from './playerDetailHelpers';

export function PlayerDecisionDashboard({
  player,
  matchLogs,
}: {
  player: Player;
  matchLogs: MatchLog[];
}): React.JSX.Element {
  const titleId = useId();
  const statlyValues = matchLogs
    .map(readMatchStatlyValue)
    .filter((value): value is number => value !== null);
  const recentStatlyValues = statlyValues.slice(0, 3);
  const seasonStatlyValue = average(statlyValues) ?? readPlayerStatlyValue(player);
  const recentStatlyValue = average(recentStatlyValues);
  const latestLog = matchLogs[0] ?? null;
  const latestStatlyValue = latestLog ? readMatchStatlyValue(latestLog) : null;
  const categoryRows = categoryProfile.map((category) => ({
    ...category,
    // Per game over match logs only: the player record mixes one match with season totals.
    value: averageMatchCategory(matchLogs, category.key),
  }));
  const topCategories = [...categoryRows]
    .filter((category) => category.value !== null)
    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0))
    .slice(0, 3)
    .map((category) => category.key);
  const injuryLabel = getInjuryLabel(player);
  const riskLabel = injuryLabel ?? 'No injury flag on player record';
  const aggregateStatsAvailable = hasAggregateStats(player);
  const coverageLabel = buildCoverageLabel(player, matchLogs.length);
  const roleSignals = [
    { label: 'Club', value: player.team?.trim() || 'Unlisted' },
    { label: 'Position', value: player.position?.trim() || 'Unlisted' },
    { label: 'Games', value: formatNumber(player.games ?? matchLogs.length) },
    { label: 'Data coverage', value: coverageLabel },
  ];

  return (
    <section className="border border-border bg-card p-4" aria-labelledby={titleId}>
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:justify-between sm:gap-6">
        <div>
          <h2 id={titleId} className="text-lg font-semibold text-foreground">
            Decision hub
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Category averages are per game, over the player&apos;s match logs.
          </p>
        </div>
        <span className={badgeStyles({ caps: false })}>
          {matchLogs.length > 0
            ? buildTrendLabel(recentStatlyValue, seasonStatlyValue)
            : 'No match data'}
        </span>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-[220px_minmax(0,1fr)_220px]">
        <div role="group" aria-labelledby={`${titleId}-form`}>
          <h3 id={`${titleId}-form`} className="text-sm font-semibold text-foreground">
            Form snapshot
          </h3>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <Metric
              label="Latest value"
              value={formatNumber(latestStatlyValue, 2)}
              detail={
                latestLog ? `R${latestLog.round} vs ${latestLog.opponent || '-'}` : 'No round log'
              }
            />
            <Metric
              label="3-game value"
              value={formatNumber(recentStatlyValue, 2)}
              detail={`${recentStatlyValues.length} games counted`}
            />
            <Metric
              label="Statly value"
              value={formatNumber(seasonStatlyValue, 2)}
              detail={
                statlyValues.length > 0
                  ? `${statlyValues.length} value samples`
                  : aggregateStatsAvailable
                    ? 'From player record'
                    : 'Pending value'
              }
            />
            <Metric
              label="Categories"
              value={formatNumber(
                categoryRows.filter((category) => category.value !== null).length
              )}
              detail="Available category averages"
            />
          </div>
        </div>

        <div role="group" aria-labelledby={`${titleId}-profile`}>
          <h3 id={`${titleId}-profile`} className="text-sm font-semibold text-foreground">
            Category profile
          </h3>
          {/* Label and value pairs read as a list (Apple, Lists and tables), down each column. */}
          <ul className="mt-3 gap-x-6 sm:columns-2">
            {categoryRows.map((category) => (
              <li
                key={category.key}
                className="flex break-inside-avoid items-center justify-between gap-4 border-b border-border py-2"
              >
                <span className="text-sm text-muted-foreground">
                  {category.label}
                  {topCategories.includes(category.key) ? (
                    <span className="ml-2 text-xs font-semibold text-foreground">Top</span>
                  ) : null}
                </span>
                <span className="text-sm font-semibold tabular-nums text-foreground">
                  {formatNumber(
                    category.value,
                    category.value !== null && category.value < 10 ? 1 : 0
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div role="group" aria-labelledby={`${titleId}-risk`}>
          <h3 id={`${titleId}-risk`} className="text-sm font-semibold text-foreground">
            Role and risk
          </h3>
          <div className="mt-3 space-y-2">
            {roleSignals.map((signal) => (
              <div
                key={signal.label}
                className="flex items-center justify-between gap-4 border-b border-border pb-2 last:border-b-0 last:pb-0"
              >
                <span className="text-sm text-muted-foreground">{signal.label}</span>
                <span className="text-sm font-semibold text-foreground">{signal.value}</span>
              </div>
            ))}
          </div>
          <div
            className={`mt-3 p-3 text-sm ${alertStyles({ tone: injuryLabel ? 'deadline' : 'success' })}`}
          >
            <span className="font-semibold">Availability:</span> {riskLabel}
          </div>
        </div>
      </div>
    </section>
  );
}

export function Metric({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail: string;
}): React.JSX.Element {
  return (
    <div>
      <div className="text-[0.6875rem] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
        {label}
      </div>
      <div className="mt-2 text-2xl font-semibold text-foreground">{value}</div>
      <div className="mt-1 truncate text-xs text-muted-foreground">{detail}</div>
    </div>
  );
}
