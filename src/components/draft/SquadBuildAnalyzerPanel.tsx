'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';

import { disclosureSummary } from '@/components/ui/Disclosure';
import { alertStyles, badgeStyles, chipStyles } from '@/components/ui/controlStyles';
import type { DraftPositionLimits } from '@/lib/draftSettings';
import { formatSignedZ, ordinal } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type { DraftPlayer } from '@/types/draft';
import { FANTASY_CATEGORIES, type FantasyCategoryKey } from '@/types/fantasyCategories';
import type { CategoryDirection } from '@/types/leagues';

import {
  buildSquadCategoryAnalysis,
  type CategoryBuildStatus,
  type LeagueTeamDraftedSquad,
} from './squadBuildAnalyzer';

export type SquadBuildSourceKey = 'drafted' | 'queued' | 'watchlist';

export interface SquadBuildAnalyzerPanelProps {
  draftedPlayers?: readonly DraftPlayer[];
  queuedPlayers?: readonly DraftPlayer[];
  watchlistPlayers?: readonly DraftPlayer[];
  categories: readonly FantasyCategoryKey[];
  puntedCategories?: readonly FantasyCategoryKey[];
  categoryDirections?: Partial<Record<FantasyCategoryKey, CategoryDirection>>;
  positionLimits?: Partial<DraftPositionLimits> | null;
  draftStatus?: string;
  defaultOpen?: boolean;
  candidatePlayer?: DraftPlayer | null;
  leagueSquads?: readonly LeagueTeamDraftedSquad[];
  viewerTeamId?: string | null;
  className?: string;
}

function statusBadgeProps(status: CategoryBuildStatus): {
  label: string;
  tone: 'brand' | 'neutral';
  className?: string;
} {
  if (status === 'strong') return { label: 'Strong', tone: 'brand' };
  if (status === 'weak') {
    return { label: 'Weak', tone: 'neutral', className: 'text-warning-text' };
  }
  if (status === 'punted') return { label: 'Punted', tone: 'neutral' };
  return { label: 'Balanced', tone: 'neutral' };
}

export function SquadBuildAnalyzerPanel({
  draftedPlayers,
  queuedPlayers = [],
  watchlistPlayers = [],
  categories,
  puntedCategories = [],
  categoryDirections,
  positionLimits,
  draftStatus,
  defaultOpen,
  candidatePlayer,
  leagueSquads,
  viewerTeamId,
  className,
}: SquadBuildAnalyzerPanelProps): React.JSX.Element | null {
  const validCategories = useMemo(
    () => categories.filter((category) => Boolean(FANTASY_CATEGORIES[category])),
    [categories]
  );

  const normalizedStatus = draftStatus?.toUpperCase() ?? '';
  const shouldAutoOpen =
    defaultOpen ?? (normalizedStatus === 'LIVE' || normalizedStatus === 'COMPLETED');
  const [isOpen, setIsOpen] = useState<boolean>(shouldAutoOpen);
  const prevAutoOpenRef = useRef<boolean>(shouldAutoOpen);

  useEffect(() => {
    if (shouldAutoOpen && !prevAutoOpenRef.current) {
      setIsOpen(true);
    }
    prevAutoOpenRef.current = shouldAutoOpen;
  }, [shouldAutoOpen]);

  const availableSources = useMemo(() => {
    const sources: Array<{
      key: SquadBuildSourceKey;
      label: string;
      players: readonly DraftPlayer[];
    }> = [];
    if (draftedPlayers !== undefined) {
      sources.push({
        key: 'drafted',
        label: `Drafted (${draftedPlayers.length})`,
        players: draftedPlayers,
      });
    }
    if (queuedPlayers.length > 0) {
      sources.push({
        key: 'queued',
        label: `Queue (${queuedPlayers.length})`,
        players: queuedPlayers,
      });
    }
    if (watchlistPlayers.length > 0) {
      sources.push({
        key: 'watchlist',
        label: `Watchlist (${watchlistPlayers.length})`,
        players: watchlistPlayers,
      });
    }
    if (sources.length === 0) {
      sources.push({
        key: 'queued',
        label: 'Queue (0)',
        players: [],
      });
    }
    return sources;
  }, [draftedPlayers, queuedPlayers, watchlistPlayers]);

  const [selectedSource, setSelectedSource] = useState<SquadBuildSourceKey | null>(null);

  const activeSource = useMemo(() => {
    if (availableSources.length === 0) return null;
    if (selectedSource) {
      const matched = availableSources.find((entry) => entry.key === selectedSource);
      if (matched) return matched;
    }
    return (
      availableSources.find((entry) => entry.players.length > 0) ?? availableSources[0] ?? null
    );
  }, [availableSources, selectedSource]);

  const analysis = useMemo(() => {
    if (!activeSource || validCategories.length === 0) return null;
    return buildSquadCategoryAnalysis({
      players: activeSource.players,
      categories: validCategories,
      puntedCategories,
      categoryDirections,
      positionLimits,
      candidatePlayer,
      leagueSquads: activeSource.key === 'drafted' ? leagueSquads : undefined,
      viewerTeamId: activeSource.key === 'drafted' ? viewerTeamId : null,
    });
  }, [
    activeSource,
    candidatePlayer,
    categoryDirections,
    leagueSquads,
    positionLimits,
    puntedCategories,
    validCategories,
    viewerTeamId,
  ]);

  if (!analysis || !activeSource || validCategories.length === 0) return null;

  const byeStacks = analysis.byeDistribution.filter((entry) => entry.isStack);

  return (
    <section
      aria-label="9-cat squad build analyser"
      className={cn('border border-border bg-card px-4 py-2 text-card-foreground', className)}
    >
      <details open={isOpen} onToggle={(event) => setIsOpen(event.currentTarget.open)}>
        <summary className={cn(disclosureSummary, 'text-sm font-semibold text-foreground')}>
          <span>
            9-cat squad build analyser · {activeSource.label} · Total Z{' '}
            {formatSignedZ(analysis.totalZ)}
            {analysis.candidate
              ? ` · + ${analysis.candidate.name} (${formatSignedZ(analysis.candidate.totalActiveZ)} Z)`
              : ''}
          </span>
        </summary>

        <div className="mt-3 space-y-4 border-t border-border pb-2 pt-3">
          {availableSources.length > 1 ? (
            <div
              className="flex flex-wrap items-center gap-2"
              role="group"
              aria-label="Squad source"
            >
              {availableSources.map((source) => {
                const isPicked = source.key === activeSource.key;
                return (
                  <button
                    key={source.key}
                    type="button"
                    aria-pressed={isPicked}
                    onClick={() => setSelectedSource(source.key)}
                    className={cn(chipStyles({ picked: isPicked, tone: 'ink' }), 'px-3 text-xs')}
                  >
                    {source.label}
                  </button>
                );
              })}
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {analysis.positionFill.map((slot) => (
              <div
                key={slot.line}
                className="border border-border bg-muted px-3 py-2 text-xs tabular-nums"
              >
                <p className="font-semibold text-foreground">{slot.line}</p>
                <p className="mt-0.5 text-sm font-bold text-foreground">
                  {slot.filled} / {slot.target}
                </p>
                <p className="text-[0.6875rem] text-muted-foreground">
                  {slot.remaining === 0 ? 'Filled' : `${slot.remaining} needed`}
                </p>
              </div>
            ))}
            <div className="border border-border bg-muted px-3 py-2 text-xs tabular-nums">
              <p className="font-semibold text-foreground">Bench / depth</p>
              <p className="mt-0.5 text-sm font-bold text-foreground">{analysis.benchOrOverflow}</p>
              <p className="text-[0.6875rem] text-muted-foreground">
                {analysis.playerCount} total {analysis.playerCount === 1 ? 'player' : 'players'}
              </p>
            </div>
          </div>

          {analysis.playerCount === 0 ? (
            <div className={cn(alertStyles({ tone: 'info' }), 'p-3 text-xs')}>
              <span className="font-semibold">9-category draft target:</span> Fill every starting
              line ({analysis.positionFill.map((s) => `${s.line} ${s.target}`).join(', ')}) and
              balance your categories so you do not overload one stat type. Inspect or pin any
              player below to preview their category Z impact.
            </div>
          ) : analysis.priorityPositions.length > 0 || analysis.weakestCategories.length > 0 ? (
            <div className={cn(alertStyles({ tone: 'info' }), 'p-3 text-xs')}>
              <span className="font-semibold">Next-pick focus:</span>{' '}
              {analysis.priorityPositions.length > 0
                ? `Unfilled lines (${analysis.priorityPositions.slice(0, 2).join(', ')})`
                : 'Starting lines covered'}
              {analysis.weakestCategories.length > 0
                ? ` · Lift ${analysis.weakestCategories.map((c) => c.label).join(' & ')}`
                : ''}
              {analysis.strongestCategories.length > 0
                ? ` · Anchored by ${analysis.strongestCategories.map((c) => c.label).join(' & ')}`
                : ''}
              .
            </div>
          ) : null}

          {analysis.candidate ? (
            <p className="text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">
                Candidate preview: + {analysis.candidate.name} ({analysis.candidate.position})
              </span>{' '}
              adds {formatSignedZ(analysis.candidate.totalActiveZ)} active Z across your categories.
            </p>
          ) : null}

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {analysis.categories.map((cat) => {
              const badge = statusBadgeProps(cat.status);
              const showRank =
                activeSource.key === 'drafted' &&
                cat.leagueRank !== null &&
                cat.leagueTeamCount !== null;
              return (
                <div
                  key={cat.category}
                  className={cn(
                    'border border-border px-3 py-2 text-xs tabular-nums',
                    cat.status === 'punted' ? 'bg-muted text-muted-foreground' : 'bg-background'
                  )}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={cn(
                        'font-semibold text-foreground',
                        cat.status === 'punted' && 'line-through text-muted-foreground'
                      )}
                    >
                      {cat.label}
                    </span>
                    <span
                      className={cn(
                        badgeStyles({ tone: badge.tone, size: 'xs', caps: false }),
                        badge.className
                      )}
                    >
                      {badge.label}
                    </span>
                  </div>
                  {cat.isLowWins || cat.isRatio ? (
                    <p className="mt-0.5 text-[0.6875rem] font-medium text-muted-foreground">
                      {[cat.isLowWins ? 'Lower wins' : null, cat.isRatio ? 'Team ratio' : null]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  ) : null}
                  <div className="mt-1 flex items-baseline justify-between gap-2">
                    <p className="font-display text-sm font-bold text-foreground">
                      {formatSignedZ(cat.totalZ)} Z
                    </p>
                    {showRank ? (
                      <span className="text-[0.6875rem] font-semibold text-muted-foreground">
                        {ordinal(cat.leagueRank!)} of {cat.leagueTeamCount}
                      </span>
                    ) : null}
                  </div>
                  <p className="text-[0.6875rem] text-muted-foreground">
                    {formatSignedZ(cat.avgZ)} avg / player
                  </p>
                  {analysis.candidate && cat.candidateDeltaZ !== null && cat.status !== 'punted' ? (
                    <p
                      className={cn(
                        'mt-0.5 text-[0.6875rem] font-semibold',
                        cat.candidateDeltaZ > 0
                          ? 'text-success'
                          : cat.candidateDeltaZ < 0
                            ? 'text-warning-text'
                            : 'text-muted-foreground'
                      )}
                    >
                      + {formatSignedZ(cat.candidateDeltaZ)} Z ({formatSignedZ(cat.projectedTotalZ)}{' '}
                      Z)
                    </p>
                  ) : null}
                </div>
              );
            })}
          </div>

          {analysis.byeDistribution.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-foreground">Mid-season byes:</span>
              {analysis.byeDistribution.map((entry) => (
                <span
                  key={entry.round}
                  className={cn(
                    badgeStyles({
                      tone: 'neutral',
                      size: 'xs',
                      caps: false,
                    }),
                    entry.isStack && 'text-warning-text'
                  )}
                  title={entry.playerNames.join(', ')}
                >
                  R{entry.round}: {entry.count}
                </span>
              ))}
              {byeStacks.length > 0 ? (
                <span className="text-warning-text">
                  Watch R{byeStacks.map((b) => b.round).join('/R')} stack exposure.
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      </details>
    </section>
  );
}
