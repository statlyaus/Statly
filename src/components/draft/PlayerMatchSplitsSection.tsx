'use client';

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';

import { disclosureSummary } from '@/components/ui/Disclosure';
import { Spinner } from '@/components/ui/Spinner';
import {
  alertStyles,
  badgeStyles,
  buttonStyles,
  chipStyles,
  tableStyles,
} from '@/components/ui/controlStyles';
import { getTeamAbbreviation } from '@/lib/teamLogos';
import { cn } from '@/lib/utils';
import { FANTASY_CATEGORIES, type FantasyCategoryKey } from '@/types/fantasyCategories';

import { formatComparisonStatValue } from './playerComparisonModel';
import {
  buildPlayerSeasonMatchAnalysis,
  isSubAffectedMatch,
  readMatchTogPct,
  readSingleMatchCategoryValue,
  SUB_AFFECTED_TOG_THRESHOLD,
  type PlayerMatchLogItem,
} from './playerMatchSplits';

const MAX_MATCH_CACHE_PLAYERS = 60;
const matchLogCache = new Map<string, PlayerMatchLogItem[]>();

function writeMatchLogCache(playerId: string, matches: PlayerMatchLogItem[]): void {
  if (matchLogCache.has(playerId)) {
    matchLogCache.delete(playerId);
  } else if (matchLogCache.size >= MAX_MATCH_CACHE_PLAYERS) {
    const oldestKey = matchLogCache.keys().next().value;
    if (oldestKey !== undefined) matchLogCache.delete(oldestKey);
  }
  matchLogCache.set(playerId, matches);
}

export function clearPlayerMatchSplitsCache(): void {
  matchLogCache.clear();
}

function formatSignedZ(value: number | null | undefined): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  const normalized = Object.is(Math.round(value * 100) / 100, -0) ? 0 : value;
  const formatted = normalized.toFixed(2);
  return normalized > 0 ? `+${formatted}` : formatted;
}

export interface PlayerMatchSplitsSectionProps {
  playerId: string;
  playerName: string;
  defaultSeason?: number | null;
  visibleCategories: readonly FantasyCategoryKey[];
  puntedCategories?: readonly FantasyCategoryKey[];
  initialMatches?: readonly PlayerMatchLogItem[];
}

export function PlayerMatchSplitsSection({
  playerId,
  playerName,
  defaultSeason,
  visibleCategories,
  puntedCategories = [],
  initialMatches,
}: PlayerMatchSplitsSectionProps): React.JSX.Element {
  const headingId = useId();
  const cachedInitial = initialMatches
    ? [...initialMatches]
    : (matchLogCache.get(playerId) ?? null);

  const [isOpen, setIsOpen] = useState<boolean>(Boolean(initialMatches));
  const [matches, setMatches] = useState<PlayerMatchLogItem[] | null>(cachedInitial);
  const [selectedSeason, setSelectedSeason] = useState<number | null>(defaultSeason ?? null);
  const [excludeSubAffected, setExcludeSubAffected] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef<number>(0);

  useEffect(() => {
    setSelectedSeason(defaultSeason ?? null);
    setExcludeSubAffected(false);
  }, [defaultSeason, playerId]);

  useEffect(() => {
    abortRef.current?.abort();
    const nextCached = initialMatches ? [...initialMatches] : (matchLogCache.get(playerId) ?? null);
    setMatches(nextCached);
    setError(null);
    setLoading(false);
    if (initialMatches) {
      setIsOpen(true);
    }
  }, [initialMatches, playerId]);

  const fetchMatches = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const requestId = ++requestIdRef.current;

    setLoading(true);
    setError(null);

    try {
      const response = await fetch(`/api/players/${encodeURIComponent(playerId)}/matches`, {
        signal: controller.signal,
      });
      if (controller.signal.aborted || requestId !== requestIdRef.current) return;

      const body = (await response.json().catch(() => null)) as {
        success?: boolean;
        data?: PlayerMatchLogItem[];
        error?: { message?: string };
      } | null;
      if (controller.signal.aborted || requestId !== requestIdRef.current) return;

      if (!response.ok || !body?.success || !Array.isArray(body.data)) {
        throw new Error(body?.error?.message ?? 'Match splits could not be loaded. Try again.');
      }

      writeMatchLogCache(playerId, body.data);
      setMatches(body.data);
    } catch (err) {
      if (controller.signal.aborted || requestId !== requestIdRef.current) return;
      setError(err instanceof Error ? err.message : 'Match splits could not be loaded. Try again.');
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, [playerId]);

  useEffect(() => {
    if (isOpen && matches === null && !loading && !error) {
      void fetchMatches();
    }
  }, [error, fetchMatches, isOpen, loading, matches]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const availableSeasons = useMemo(() => {
    if (!matches || matches.length === 0) return [];
    return Array.from(new Set(matches.map((item) => item.season))).sort((a, b) => b - a);
  }, [matches]);

  const analysis = useMemo(() => {
    if (!matches || matches.length === 0) return null;
    return buildPlayerSeasonMatchAnalysis({
      matches,
      season: selectedSeason ?? defaultSeason ?? null,
      categories: visibleCategories,
      excludeSubAffected,
    });
  }, [defaultSeason, excludeSubAffected, matches, selectedSeason, visibleCategories]);

  const puntedSet = useMemo(
    () => new Set<FantasyCategoryKey>(puntedCategories),
    [puntedCategories]
  );
  const recentGames = useMemo(() => analysis?.matches.slice(0, 8) ?? [], [analysis]);

  return (
    <section aria-labelledby={headingId} className="border border-border bg-card">
      <details
        open={isOpen}
        onToggle={(event) => {
          setIsOpen((event.currentTarget as HTMLDetailsElement).open);
        }}
        className="px-4 py-2"
      >
        <summary
          id={headingId}
          className={cn(disclosureSummary, 'text-sm font-semibold text-foreground')}
        >
          Role splits, consistency &amp; match log
        </summary>

        {isOpen ? (
          <div className="mt-3 space-y-4 border-t border-border pb-2 pt-3">
            {loading && !matches ? (
              <div className="flex items-center justify-center py-6">
                <Spinner label={`Loading match splits for ${playerName}`} />
              </div>
            ) : error ? (
              <div
                role="alert"
                className={cn(
                  alertStyles({ tone: 'error' }),
                  'flex flex-wrap items-center justify-between gap-3 p-3 text-sm'
                )}
              >
                <span>{error}</span>
                <button
                  type="button"
                  onClick={() => void fetchMatches()}
                  className={buttonStyles({
                    variant: 'outline',
                    size: 'sm',
                    className: 'max-sm:min-h-11',
                  })}
                >
                  Try again
                </button>
              </div>
            ) : !analysis ? (
              <p className="bg-muted p-3 text-sm text-muted-foreground">
                No round-by-round match logs recorded yet for {playerName}.
              </p>
            ) : (
              <>
                {(availableSeasons.length > 1 || analysis.subAffectedGames > 0) && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    {availableSeasons.length > 1 ? (
                      <div
                        className="flex flex-wrap items-center gap-2"
                        role="group"
                        aria-label="Match log season"
                      >
                        {availableSeasons.map((season) => {
                          const isPicked = analysis.season === season;
                          return (
                            <button
                              key={season}
                              type="button"
                              aria-pressed={isPicked}
                              onClick={() => {
                                setSelectedSeason(season);
                                setExcludeSubAffected(false);
                              }}
                              className={cn(chipStyles({ picked: isPicked }), 'px-3 text-xs')}
                            >
                              {season}
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div />
                    )}

                    {analysis.subAffectedGames > 0 ? (
                      <button
                        type="button"
                        aria-pressed={analysis.excludeSubAffected}
                        onClick={() => setExcludeSubAffected((current) => !current)}
                        className={cn(
                          chipStyles({ picked: analysis.excludeSubAffected }),
                          'px-3 text-xs'
                        )}
                      >
                        Exclude &lt;{SUB_AFFECTED_TOG_THRESHOLD}% TOG ({analysis.subAffectedGames})
                      </button>
                    ) : null}
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div className="border border-border bg-muted px-3 py-2.5">
                    <p className="text-xs font-medium text-muted-foreground">
                      Positive 9-cat Z games ({analysis.season})
                    </p>
                    <p className="mt-1 font-display text-base font-bold tabular-nums text-foreground">
                      {analysis.consistency.scoredZGames > 0
                        ? `${analysis.consistency.positiveZGames} of ${analysis.consistency.scoredZGames}`
                        : `${analysis.consistency.games} GP`}
                    </p>
                  </div>
                  <div className="border border-border bg-muted px-3 py-2.5">
                    <p className="text-xs font-medium text-muted-foreground">
                      Median 9-cat match Z
                    </p>
                    <p className="mt-1 font-display text-base font-bold tabular-nums text-foreground">
                      {formatSignedZ(analysis.consistency.medianMatchZ)}
                    </p>
                  </div>
                  <div className="border border-border bg-muted px-3 py-2.5">
                    <p className="text-xs font-medium text-muted-foreground">Floor to ceiling</p>
                    <p className="mt-1 text-xs font-semibold tabular-nums text-foreground">
                      {analysis.consistency.floorMatch && analysis.consistency.bestMatch
                        ? `R${analysis.consistency.floorMatch.round} (${formatSignedZ(analysis.consistency.floorMatch.zScore)}) to R${analysis.consistency.bestMatch.round} (${formatSignedZ(analysis.consistency.bestMatch.zScore)})`
                        : '—'}
                    </p>
                  </div>
                </div>

                <div className={tableStyles.frame}>
                  <table className={cn(tableStyles.table, 'tabular-nums')}>
                    <caption className="sr-only">
                      {analysis.season} role and form splits for {playerName}
                    </caption>
                    <thead>
                      <tr className={cn(tableStyles.headRow, 'bg-muted')}>
                        <th scope="col" className={tableStyles.th}>
                          Split ({analysis.season})
                        </th>
                        <th scope="col" className={cn(tableStyles.th, tableStyles.number)}>
                          TOG%
                        </th>
                        <th scope="col" className={cn(tableStyles.th, tableStyles.number)}>
                          9-cat Z
                        </th>
                        {visibleCategories.map((category) => {
                          const cat = FANTASY_CATEGORIES[category];
                          return (
                            <th
                              key={category}
                              scope="col"
                              className={cn(
                                tableStyles.th,
                                tableStyles.number,
                                puntedSet.has(category) && 'line-through'
                              )}
                            >
                              <abbr title={cat.label} className="no-underline">
                                {cat.abbrev ?? cat.shortLabel ?? cat.label}
                              </abbr>
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {analysis.splits.map((split) => (
                        <tr key={split.id} className={tableStyles.row}>
                          <th
                            scope="row"
                            className={cn(
                              tableStyles.td,
                              'whitespace-nowrap font-semibold text-foreground'
                            )}
                          >
                            <span>{split.label}</span>
                            {typeof split.zDeltaVsSeason === 'number' &&
                            Math.abs(split.zDeltaVsSeason) >= 0.25 ? (
                              <span
                                className={cn(
                                  badgeStyles({
                                    tone: split.zDeltaVsSeason > 0 ? 'brand' : 'warning',
                                    size: 'xs',
                                    caps: false,
                                  }),
                                  'ml-2'
                                )}
                              >
                                {formatSignedZ(split.zDeltaVsSeason)} Z
                              </span>
                            ) : null}
                          </th>
                          <td
                            className={cn(
                              tableStyles.td,
                              tableStyles.number,
                              'text-muted-foreground'
                            )}
                          >
                            {typeof split.avgTogPct === 'number'
                              ? `${split.avgTogPct.toFixed(0)}%`
                              : '—'}
                          </td>
                          <td
                            className={cn(
                              tableStyles.td,
                              tableStyles.number,
                              'font-bold text-foreground'
                            )}
                          >
                            {formatSignedZ(split.avgMatchZ)}
                          </td>
                          {visibleCategories.map((category) => (
                            <td
                              key={category}
                              className={cn(
                                tableStyles.td,
                                tableStyles.number,
                                puntedSet.has(category)
                                  ? 'text-muted-foreground line-through'
                                  : 'text-foreground'
                              )}
                            >
                              {formatComparisonStatValue(
                                split.values[category],
                                category,
                                'perGame'
                              )}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {recentGames.length > 0 ? (
                  <div>
                    <h4 className="mb-2 text-xs font-semibold text-muted-foreground">
                      Recent rounds ({analysis.season}, latest {recentGames.length})
                    </h4>
                    <div className={tableStyles.frame}>
                      <table className={cn(tableStyles.table, 'tabular-nums')}>
                        <caption className="sr-only">
                          Recent {analysis.season} round-by-round stats for {playerName}
                        </caption>
                        <thead>
                          <tr className={cn(tableStyles.headRow, 'bg-muted')}>
                            <th scope="col" className={tableStyles.th}>
                              Rd
                            </th>
                            <th scope="col" className={tableStyles.th}>
                              Opp
                            </th>
                            <th scope="col" className={cn(tableStyles.th, tableStyles.number)}>
                              TOG%
                            </th>
                            <th scope="col" className={cn(tableStyles.th, tableStyles.number)}>
                              Match Z
                            </th>
                            {visibleCategories.map((category) => {
                              const cat = FANTASY_CATEGORIES[category];
                              return (
                                <th
                                  key={category}
                                  scope="col"
                                  className={cn(
                                    tableStyles.th,
                                    tableStyles.number,
                                    puntedSet.has(category) && 'line-through'
                                  )}
                                >
                                  <abbr title={cat.label} className="no-underline">
                                    {cat.abbrev ?? cat.shortLabel ?? cat.label}
                                  </abbr>
                                </th>
                              );
                            })}
                          </tr>
                        </thead>
                        <tbody>
                          {recentGames.map((game) => (
                            <tr
                              key={`${game.season}:${game.round}:${game.opponent}`}
                              className={tableStyles.row}
                            >
                              <th
                                scope="row"
                                className={cn(tableStyles.td, 'font-semibold text-foreground')}
                              >
                                R{game.round}
                              </th>
                              <td className={cn(tableStyles.td, 'text-muted-foreground')}>
                                {getTeamAbbreviation(game.opponent)}
                              </td>
                              <td
                                className={cn(
                                  tableStyles.td,
                                  tableStyles.number,
                                  'text-muted-foreground'
                                )}
                              >
                                {(() => {
                                  const tog = readMatchTogPct(game);
                                  if (tog === null) return '—';
                                  return (
                                    <span className="inline-flex items-center gap-1">
                                      <span>{Math.round(tog)}%</span>
                                      {isSubAffectedMatch(game) ? (
                                        <span
                                          className={badgeStyles({
                                            tone: 'warning',
                                            size: 'xs',
                                            caps: false,
                                          })}
                                        >
                                          Sub
                                        </span>
                                      ) : null}
                                    </span>
                                  );
                                })()}
                              </td>
                              <td
                                className={cn(
                                  tableStyles.td,
                                  tableStyles.number,
                                  'font-semibold text-foreground'
                                )}
                              >
                                {formatSignedZ(game.statlyZScore)}
                              </td>
                              {visibleCategories.map((category) => (
                                <td
                                  key={category}
                                  className={cn(
                                    tableStyles.td,
                                    tableStyles.number,
                                    puntedSet.has(category)
                                      ? 'text-muted-foreground line-through'
                                      : 'text-foreground'
                                  )}
                                >
                                  {formatComparisonStatValue(
                                    readSingleMatchCategoryValue(game, category),
                                    category,
                                    'totals'
                                  )}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </div>
        ) : null}
      </details>
    </section>
  );
}
