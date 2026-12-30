'use client';

import { useId } from 'react';
import type { Player } from '@/types/players';
import type { MatchLog } from '@/types/matchLogs';
import { FANTASY_CATEGORIES } from '@/types/fantasyCategories';
import { alertStyles, badgeStyles } from '@/components/ui/controlStyles';
import { readPerGameValue } from '@/lib/players/readPerGameValue';
import { getTeamAbbreviation } from '@/lib/teamLogos';
import {
  average,
  averageMatchCategory,
  averageMatchCategoryZ,
  buildCoverageLabel,
  buildTrendLabel,
  categoryProfile,
  formatNumber,
  formatStatlyZ,
  getInjuryLabel,
  hasAggregateStats,
  readMatchStatlyValue,
  readPlayerStatlyValue,
  readShownSeason,
} from './playerDetailHelpers';

function zToneClass(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return 'text-muted-foreground';
  if (value >= 0.5) return 'text-success';
  if (value <= -0.5) return 'text-warning-text';
  return 'text-foreground';
}

function categoryTier(zScore: number | null): { label: string; className: string } | null {
  if (zScore === null || !Number.isFinite(zScore)) return null;
  if (zScore >= 0.5) return { label: 'Strength', className: 'text-success' };
  if (zScore <= -0.5) return { label: 'Drag', className: 'text-warning-text' };
  return { label: 'Neutral', className: 'text-muted-foreground' };
}

function barFillPercent(zScore: number): number {
  const clamped = Math.min(Math.abs(zScore), 2.5);
  return Math.round((clamped / 2.5) * 100);
}

export function PlayerDecisionDashboard({
  player,
  matchLogs,
  loading = false,
}: {
  player: Player;
  matchLogs: MatchLog[];
  /** The match logs are still loading, so an empty list does not mean he has none. */
  loading?: boolean;
}): React.JSX.Element {
  const titleId = useId();

  const scoredLogs = matchLogs
    .map((log) => ({ log, z: readMatchStatlyValue(log) }))
    .filter((entry): entry is { log: MatchLog; z: number } => entry.z !== null);

  const statlyValues = scoredLogs.map((entry) => entry.z);
  const recentStatlyValues = statlyValues.slice(0, 3);
  const seasonStatlyValue = average(statlyValues) ?? readPlayerStatlyValue(player);
  const recentStatlyValue = average(recentStatlyValues);
  const latestEntry = scoredLogs[0] ?? null;
  const latestLog = latestEntry?.log ?? matchLogs[0] ?? null;
  const latestStatlyValue = latestEntry?.z ?? null;

  const minZ = statlyValues.length > 0 ? Math.min(...statlyValues) : null;
  const maxZ = statlyValues.length > 0 ? Math.max(...statlyValues) : null;
  const recentDelta =
    recentStatlyValue !== null && seasonStatlyValue !== null
      ? recentStatlyValue - seasonStatlyValue
      : null;

  const recentFormStrip = scoredLogs.slice(0, 5).reverse();

  // With no match logs the stored season still gives per-game averages. It has no Z or form.
  const season = !loading && matchLogs.length === 0 ? readShownSeason(player) : null;
  const categoryRows = categoryProfile.map((category) => ({
    ...category,
    value: season
      ? readPerGameValue(season, category.key)
      : averageMatchCategory(matchLogs, category.key),
    avgZ: averageMatchCategoryZ(matchLogs, category.key),
  }));
  const hasCategoryZ = categoryRows.some((category) => category.avgZ !== null);

  const strongestCategories = [...categoryRows]
    .filter((category): category is typeof category & { avgZ: number } => category.avgZ !== null)
    .filter((category) => category.avgZ >= 0.25)
    .sort((a, b) => b.avgZ - a.avgZ)
    .slice(0, 2);

  const dragCategories = [...categoryRows]
    .filter((category): category is typeof category & { avgZ: number } => category.avgZ !== null)
    .filter((category) => category.avgZ <= -0.25)
    .sort((a, b) => a.avgZ - b.avgZ)
    .slice(0, 2);

  const injuryLabel = getInjuryLabel(player);
  // Fit only on evidence: with no current injury list the page says so and shows no badge.
  const injuryListRead = player.injury !== undefined;
  const riskLabel = injuryLabel ?? (injuryListRead ? 'No injury listed' : 'No current injury list');
  const aggregateStatsAvailable = hasAggregateStats(player);
  const coverageLabel = buildCoverageLabel(player, matchLogs.length);
  const trendLabel =
    matchLogs.length > 0 ? buildTrendLabel(recentStatlyValue, seasonStatlyValue) : 'No match data';
  const trendBadgeTone =
    recentDelta === null || Math.abs(recentDelta) < 0.5
      ? 'neutral'
      : recentDelta > 0
        ? 'brand'
        : 'warning';

  const roleSignals = [
    { label: 'Club', value: player.team?.trim() || 'Unlisted' },
    { label: 'Position', value: player.position?.trim() || 'Unlisted' },
    { label: 'Games', value: formatNumber(player.games ?? matchLogs.length) },
    { label: 'Coverage', value: coverageLabel },
  ];

  return (
    <section className="border border-border bg-card" aria-labelledby={titleId}>
      {/* Header band */}
      <div className="flex flex-col gap-3 border-b border-border px-4 py-4 sm:flex-row sm:items-end sm:justify-between sm:px-6">
        <div className="min-w-0">
          <p className="font-display text-[0.6875rem] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            9-category verdict
          </p>
          <h2 id={titleId} className="heading-card mt-1 text-foreground">
            Decision hub
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {season
              ? 'Season averages for each category. Statly Z and form need match logs.'
              : 'Per-game Statly Z and category averages over the player\u2019s match logs.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={badgeStyles({ tone: trendBadgeTone, caps: false })}>{trendLabel}</span>
          {injuryListRead ? (
            <span
              className={badgeStyles({ tone: injuryLabel ? 'warning' : 'neutral', caps: false })}
            >
              {injuryLabel ? 'Injury flag' : 'No injury listed'}
            </span>
          ) : null}
        </div>
      </div>

      {/* Hero KPI scoreboard strip */}
      <div role="group" aria-labelledby={`${titleId}-form`} className="border-b border-border">
        <h3 id={`${titleId}-form`} className="sr-only">
          Form snapshot
        </h3>
        <div className="grid grid-cols-2 divide-y divide-border sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="px-4 py-4 sm:px-6">
            <Metric
              label="Statly Z"
              value={formatStatlyZ(seasonStatlyValue, 2)}
              valueClassName={zToneClass(seasonStatlyValue)}
              detail={
                statlyValues.length > 0
                  ? `${statlyValues.length} scored ${statlyValues.length === 1 ? 'game' : 'games'}`
                  : seasonStatlyValue !== null && aggregateStatsAvailable
                    ? 'From player record'
                    : 'Pending Z-score'
              }
            />
          </div>
          <div className="border-l border-border px-4 py-4 sm:border-l-0 sm:px-6">
            <Metric
              label="Last 3 games"
              value={formatStatlyZ(recentStatlyValue, 2)}
              valueClassName={zToneClass(recentStatlyValue)}
              detail={
                recentDelta !== null
                  ? `${formatStatlyZ(recentDelta, 2)} vs season`
                  : `${recentStatlyValues.length} games counted`
              }
            />
          </div>
          <div className="px-4 py-4 sm:px-6">
            <Metric
              label="Latest round"
              value={formatStatlyZ(latestStatlyValue, 2)}
              valueClassName={zToneClass(latestStatlyValue)}
              detail={
                latestLog ? `R${latestLog.round} vs ${latestLog.opponent || '-'}` : 'No round log'
              }
            />
          </div>
          <div className="border-l border-border px-4 py-4 sm:border-l-0 sm:px-6">
            <Metric
              label="Floor to ceiling"
              value={
                minZ !== null && maxZ !== null
                  ? `${formatStatlyZ(minZ, 1)} to ${formatStatlyZ(maxZ, 1)}`
                  : '-'
              }
              valueClassName="text-foreground"
              compact
              detail={
                statlyValues.length > 1
                  ? `${formatNumber(maxZ! - minZ!, 2)} Z spread`
                  : 'Needs two scored games'
              }
            />
          </div>
        </div>
      </div>

      {/* Recent round-by-round form strip */}
      {recentFormStrip.length > 0 && (
        <div className="border-b border-border bg-muted px-4 py-3 sm:px-6">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-display text-[0.6875rem] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                Recent form (Statly Z)
              </p>
              <p className="text-xs text-muted-foreground">
                0.00 is AFL per-game average across the nine categories
              </p>
            </div>
            <ol
              aria-label="Recent round Statly Z scores"
              className="flex flex-wrap items-center gap-x-4 gap-y-2"
            >
              {recentFormStrip.map(({ log, z }) => {
                const oppAbbr = getTeamAbbreviation(log.opponent || '') || log.opponent || '-';
                return (
                  <li
                    key={`${log.season ?? ''}-${log.round}-${log.opponent}`}
                    className="flex items-baseline gap-1.5 text-sm"
                  >
                    <span className="font-display text-xs font-semibold text-muted-foreground">
                      R{log.round} {oppAbbr}
                    </span>
                    <span className={`font-semibold tabular-nums ${zToneClass(z)}`}>
                      {formatStatlyZ(z, 2)}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      )}

      {/* Main body: Category profile + Role & takeaways */}
      <div className="grid grid-cols-1 gap-6 px-4 py-5 sm:px-6 lg:grid-cols-[minmax(0,1fr)_272px] lg:gap-8">
        <div role="group" aria-labelledby={`${titleId}-profile`} className="min-w-0">
          <h3 id={`${titleId}-profile`} className="font-display text-sm font-bold text-foreground">
            Category profile
          </h3>
          <p className="mt-1 font-display text-[0.6875rem] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            {season
              ? `Season averages, ${player.statsSeason}`
              : hasCategoryZ
                ? 'Per-game averages and average Z-score'
                : 'Per-game averages'}
          </p>

          <ul className="mt-3 divide-y divide-border">
            {categoryRows.map((category) => {
              const tier = categoryTier(category.avgZ);
              const avgZ = category.avgZ;
              const isPercentage = FANTASY_CATEGORIES[category.key]?.format === 'percentage';
              const formattedAvg =
                category.value === null
                  ? '-'
                  : isPercentage
                    ? `${formatNumber(category.value, 1)}%`
                    : formatNumber(category.value, category.value < 10 ? 1 : 0);
              return (
                <li
                  key={category.key}
                  className={
                    hasCategoryZ
                      ? 'grid grid-cols-[minmax(0,1fr)_56px_68px] items-center gap-x-3 py-2.5 sm:grid-cols-[minmax(0,180px)_minmax(96px,1fr)_56px_68px]'
                      : 'flex items-center justify-between gap-4 py-2.5'
                  }
                >
                  <span className="min-w-0 text-sm font-medium text-foreground">
                    {category.label}
                  </span>

                  {hasCategoryZ && (
                    <div className="hidden items-center sm:flex" aria-hidden="true">
                      <div className="grid h-2 w-full grid-cols-2 bg-muted">
                        <div className="flex justify-end border-r border-foreground">
                          {avgZ !== null && avgZ < 0 ? (
                            <div
                              className="h-full bg-warning-text"
                              style={{ width: `${barFillPercent(avgZ)}%` }}
                            />
                          ) : null}
                        </div>
                        <div className="flex justify-start">
                          {avgZ !== null && avgZ > 0 ? (
                            <div
                              className="h-full bg-primary"
                              style={{ width: `${barFillPercent(avgZ)}%` }}
                            />
                          ) : null}
                        </div>
                      </div>
                    </div>
                  )}

                  <span className="text-right text-sm font-semibold tabular-nums text-foreground">
                    {formattedAvg}
                  </span>

                  {hasCategoryZ && (
                    <span
                      className={`text-right text-xs font-semibold tabular-nums ${tier?.className ?? 'text-muted-foreground'}`}
                    >
                      {avgZ !== null ? `${formatStatlyZ(avgZ, 2)} Z` : '-'}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>

        <div
          role="group"
          aria-labelledby={`${titleId}-risk`}
          className="min-w-0 border-t border-border pt-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0"
        >
          {hasCategoryZ && (
            <div className="mb-6 border-b border-border pb-5">
              <h3 className="font-display text-sm font-bold text-foreground">Category edge</h3>
              <dl className="mt-3 space-y-3 text-sm">
                <div>
                  <dt className="font-display text-[0.6875rem] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                    Strengths
                  </dt>
                  <dd className="mt-1 font-medium text-foreground">
                    {strongestCategories.length > 0
                      ? strongestCategories
                          .map((cat) => `${cat.label} (${formatStatlyZ(cat.avgZ, 2)} Z)`)
                          .join(', ')
                      : 'No category above +0.25 Z yet'}
                  </dd>
                </div>
                <div>
                  <dt className="font-display text-[0.6875rem] font-bold uppercase tracking-[0.1em] text-muted-foreground">
                    Watch areas
                  </dt>
                  <dd className="mt-1 font-medium text-foreground">
                    {dragCategories.length > 0
                      ? dragCategories
                          .map((cat) => `${cat.label} (${formatStatlyZ(cat.avgZ, 2)} Z)`)
                          .join(', ')
                      : 'No category below -0.25 Z'}
                  </dd>
                </div>
              </dl>
            </div>
          )}

          <h3 id={`${titleId}-risk`} className="font-display text-sm font-bold text-foreground">
            Role and risk
          </h3>
          <dl className="mt-3 divide-y divide-border text-sm">
            {roleSignals.map((signal) => (
              <div key={signal.label} className="flex items-center justify-between gap-4 py-2">
                <dt className="text-muted-foreground">{signal.label}</dt>
                <dd className="text-right font-semibold text-foreground">{signal.value}</dd>
              </div>
            ))}
          </dl>
          <div
            className={`mt-4 p-3 text-sm ${alertStyles({ tone: injuryLabel ? 'deadline' : injuryListRead ? 'success' : 'outage' })}`}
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
  valueClassName = 'text-foreground',
  compact = false,
}: {
  label: string;
  value: string;
  detail: string;
  valueClassName?: string;
  compact?: boolean;
}): React.JSX.Element {
  return (
    <div className="min-w-0">
      <div className="font-display text-[0.6875rem] font-bold uppercase tracking-[0.1em] text-muted-foreground">
        {label}
      </div>
      <div
        className={`mt-1.5 font-display font-black tabular-nums leading-tight ${
          compact ? 'text-xl sm:text-2xl' : 'text-2xl sm:text-3xl'
        } ${valueClassName}`}
      >
        {value}
      </div>
      <div className="mt-1 text-xs text-muted-foreground">{detail}</div>
    </div>
  );
}
