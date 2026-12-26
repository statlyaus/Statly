'use client';

import React, { useMemo, useState } from 'react';

import { disclosureSummary } from '@/components/ui/Disclosure';
import { alertStyles, badgeStyles, chipStyles } from '@/components/ui/controlStyles';
import type { DraftPositionLimits } from '@/lib/draftSettings';
import { cn } from '@/lib/utils';
import type { DraftPlayer } from '@/types/draft';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';

import { buildSquadCategoryAnalysis, type CategoryBuildStatus } from './squadBuildAnalyzer';

export type SquadBuildSourceKey = 'drafted' | 'queued' | 'watchlist';

export interface SquadBuildAnalyzerPanelProps {
  draftedPlayers?: readonly DraftPlayer[];
  queuedPlayers?: readonly DraftPlayer[];
  watchlistPlayers?: readonly DraftPlayer[];
  categories: readonly FantasyCategoryKey[];
  puntedCategories?: readonly FantasyCategoryKey[];
  positionLimits?: Partial<DraftPositionLimits> | null;
  className?: string;
}

function formatSignedZ(value: number): string {
  const normalized = Object.is(Math.round(value * 100) / 100, -0) ? 0 : value;
  const formatted = normalized.toFixed(2);
  return normalized > 0 ? `+${formatted}` : formatted;
}

function statusBadgeProps(status: CategoryBuildStatus): {
  label: string;
  tone: 'brand' | 'neutral' | 'warning';
} {
  if (status === 'strong') return { label: 'Strong', tone: 'brand' };
  if (status === 'weak') return { label: 'Weak', tone: 'warning' };
  if (status === 'punted') return { label: 'Punted', tone: 'neutral' };
  return { label: 'Balanced', tone: 'neutral' };
}

export function SquadBuildAnalyzerPanel({
  draftedPlayers = [],
  queuedPlayers = [],
  watchlistPlayers = [],
  categories,
  puntedCategories = [],
  positionLimits,
  className,
}: SquadBuildAnalyzerPanelProps): React.JSX.Element | null {
  const availableSources = useMemo(() => {
    const sources: Array<{
      key: SquadBuildSourceKey;
      label: string;
      players: readonly DraftPlayer[];
    }> = [];
    if (draftedPlayers.length > 0) {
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
    return sources;
  }, [draftedPlayers, queuedPlayers, watchlistPlayers]);

  const [selectedSource, setSelectedSource] = useState<SquadBuildSourceKey | null>(null);

  const activeSource = useMemo(() => {
    if (availableSources.length === 0) return null;
    if (selectedSource) {
      const matched = availableSources.find((entry) => entry.key === selectedSource);
      if (matched) return matched;
    }
    return availableSources[0] ?? null;
  }, [availableSources, selectedSource]);

  const analysis = useMemo(() => {
    if (!activeSource) return null;
    return buildSquadCategoryAnalysis({
      players: activeSource.players,
      categories,
      puntedCategories,
      positionLimits,
    });
  }, [activeSource, categories, positionLimits, puntedCategories]);

  if (!analysis || !activeSource) return null;

  const byeStacks = analysis.byeDistribution.filter((entry) => entry.isStack);

  return (
    <section
      aria-label="9-cat squad build analyser"
      className={cn('border border-border bg-card px-4 py-2 text-card-foreground', className)}
    >
      <details>
        <summary className={cn(disclosureSummary, 'text-sm font-semibold text-foreground')}>
          <span>
            9-cat squad build analyser · {activeSource.label} · Total Z{' '}
            {formatSignedZ(analysis.totalZ)}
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
                    className={cn(chipStyles({ picked: isPicked }), 'px-3 text-xs')}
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
                {analysis.playerCount} total players
              </p>
            </div>
          </div>

          {(analysis.priorityPositions.length > 0 || analysis.weakestCategories.length > 0) && (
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
          )}

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {analysis.categories.map((cat) => {
              const badge = statusBadgeProps(cat.status);
              return (
                <div
                  key={cat.category}
                  className={cn(
                    'border border-border bg-background px-3 py-2 text-xs tabular-nums',
                    cat.status === 'punted' && 'opacity-70'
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
                    <span className={badgeStyles({ tone: badge.tone, size: 'xs', caps: false })}>
                      {badge.label}
                    </span>
                  </div>
                  <p className="mt-1 font-display text-sm font-bold text-foreground">
                    {formatSignedZ(cat.totalZ)} Z
                  </p>
                  <p className="text-[0.6875rem] text-muted-foreground">
                    {formatSignedZ(cat.avgZ)} avg / player
                  </p>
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
                  className={badgeStyles({
                    tone: entry.isStack ? 'warning' : 'neutral',
                    size: 'xs',
                    caps: false,
                  })}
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
