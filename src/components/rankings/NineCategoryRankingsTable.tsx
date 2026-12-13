'use client';

import React from 'react';
import { ArrowDown, Flame, Minus, Star, TrendingDown, TrendingUp } from 'lucide-react';

import { tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import { FANTASY_CATEGORIES, REAL_DATA_NINE_CATEGORY_PRESET } from '@/types/fantasyCategories';

type RankingCategory = (typeof REAL_DATA_NINE_CATEGORY_PRESET)[number];

export interface PlayerCategoryRanking {
  playerId: string;
  playerName: string;
  team: string;
  position: string;
  games: number;
  overall: number;
  rank: number;
  categories: Record<
    RankingCategory,
    {
      /** Null when the player never reported the stat. */
      perGame: number | null;
      zScore: number | null;
    }
  >;
}

interface Props {
  players: PlayerCategoryRanking[];
}

// The league's nine categories, labelled from their definitions.
const CATEGORY_COLUMNS = REAL_DATA_NINE_CATEGORY_PRESET.map((key) => ({
  key,
  label: FANTASY_CATEGORIES[key].label,
  shortLabel: FANTASY_CATEGORIES[key].shortLabel ?? FANTASY_CATEGORIES[key].label,
}));

function NineCategoryRankingsTable({ players }: Props): React.JSX.Element {
  const getStatColor = (zScore: number) => {
    if (zScore >= 2) return 'text-background bg-success';
    if (zScore >= 1) return 'text-success bg-success-soft';
    if (zScore >= 0.5) return 'text-secondary-foreground bg-secondary';
    if (zScore >= -0.5) return 'text-foreground bg-muted';
    if (zScore >= -1) return 'text-warning-text bg-warning-soft';
    return 'border border-foreground bg-card text-foreground';
  };

  const getStatTier = (zScore: number): { icon: React.JSX.Element; label: string } => {
    const className = 'mx-auto size-3.5';
    if (zScore >= 2) {
      return { icon: <Flame aria-hidden="true" className={className} />, label: 'Elite' };
    }
    if (zScore >= 1) {
      return { icon: <Star aria-hidden="true" className={className} />, label: 'Excellent' };
    }
    if (zScore >= 0.5) {
      return {
        icon: <TrendingUp aria-hidden="true" className={className} />,
        label: 'Above average',
      };
    }
    if (zScore >= -0.5) {
      return { icon: <Minus aria-hidden="true" className={className} />, label: 'Average' };
    }
    if (zScore >= -1) {
      return {
        icon: <TrendingDown aria-hidden="true" className={className} />,
        label: 'Below average',
      };
    }
    return { icon: <ArrowDown aria-hidden="true" className={className} />, label: 'Poor' };
  };

  return (
    <div className={cn(tableStyles.frame, 'relative overflow-hidden print:overflow-visible')}>
      <div
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Scrollable table needs a keyboard-scroll target.
        tabIndex={0}
        role="region"
        aria-label="Nine category player rankings"
        className="overflow-x-auto focus-visible:outline-[3px] focus-visible:outline-dashed focus-visible:outline-ring focus-visible:-outline-offset-[3px] lg:max-h-[80vh] lg:overflow-auto print:max-h-none print:overflow-visible"
      >
        <table className={cn(tableStyles.table, 'min-w-full')}>
          <caption className="sr-only">Nine category player rankings table</caption>
          <thead className="sticky top-0 z-50 border-b-[1.5px] border-foreground bg-muted print:static">
            <tr className={cn(tableStyles.headRow, 'border-b-[1.5px] border-foreground bg-muted')}>
              <th scope="col" className={cn(tableStyles.th, 'sticky top-0 bg-muted px-3')}>
                Rank
              </th>
              {/* Player stays pinned on sideways scroll; Rank scrolls under it. */}
              <th scope="col" className={cn(tableStyles.th, 'sticky left-0 top-0 z-10 bg-muted')}>
                Player
              </th>
              <th scope="col" className={cn(tableStyles.th, 'sticky top-0 bg-muted px-3')}>
                Team
              </th>
              <th scope="col" className={cn(tableStyles.th, 'sticky top-0 bg-muted px-3')}>
                <abbr title="Position" className="no-underline">
                  Pos
                </abbr>
              </th>
              <th
                scope="col"
                className={cn(tableStyles.th, tableStyles.number, 'sticky top-0 bg-muted px-3')}
              >
                Games
              </th>
              <th
                scope="col"
                className={cn(tableStyles.th, tableStyles.number, 'sticky top-0 bg-muted px-3')}
              >
                Overall
              </th>
              {CATEGORY_COLUMNS.map(({ key, label, shortLabel }) => (
                <th
                  key={key}
                  scope="col"
                  className={cn(tableStyles.th, tableStyles.number, 'sticky top-0 bg-muted px-2')}
                >
                  <abbr title={label} className="no-underline">
                    {shortLabel}
                  </abbr>
                </th>
              ))}
            </tr>
          </thead>

          <tbody className="bg-card">
            {players.map((player) => (
              <tr key={player.playerId} className={cn(tableStyles.row, 'hover:bg-muted')}>
                <td className={cn(tableStyles.td, 'whitespace-nowrap px-3')}>
                  <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-secondary text-secondary-foreground text-sm font-bold">
                    {player.rank}
                  </span>
                </td>
                <td
                  className={cn(
                    tableStyles.td,
                    'sticky left-0 z-[1] whitespace-nowrap bg-card shadow-[1px_0_0_0_var(--border)]'
                  )}
                >
                  <div className="text-sm font-medium text-foreground">{player.playerName}</div>
                </td>
                <td className={cn(tableStyles.td, 'whitespace-nowrap px-3')}>
                  <span className="text-sm text-muted-foreground">{player.team}</span>
                </td>
                <td className={cn(tableStyles.td, 'whitespace-nowrap px-3')}>
                  <span className="text-sm text-muted-foreground">{player.position}</span>
                </td>
                <td className={cn(tableStyles.td, tableStyles.number, 'whitespace-nowrap px-3')}>
                  <span className="text-sm font-medium text-foreground">{player.games}</span>
                </td>
                <td className={cn(tableStyles.td, tableStyles.number, 'whitespace-nowrap px-3')}>
                  <span className="text-sm font-bold text-foreground">
                    {Number.isFinite(player.overall) ? player.overall.toFixed(1) : '0.0'}
                  </span>
                </td>

                {CATEGORY_COLUMNS.map(({ key: cat, label }) => {
                  const perGame = player.categories?.[cat]?.perGame ?? null;
                  const z = player.categories?.[cat]?.zScore ?? null;
                  if (perGame === null || z === null) {
                    // A stat the player never reported is missing, not zero.
                    return (
                      <td
                        key={cat}
                        className={cn(tableStyles.td, tableStyles.number, 'whitespace-nowrap px-2')}
                      >
                        <span className="text-xs text-muted-foreground" aria-hidden="true">
                          –
                        </span>
                        <span className="sr-only">{label} not reported</span>
                      </td>
                    );
                  }
                  const tier = getStatTier(z);
                  return (
                    <td
                      key={cat}
                      className={cn(tableStyles.td, tableStyles.number, 'whitespace-nowrap px-2')}
                    >
                      <div className={`text-xs px-1 py-1 rounded ${getStatColor(z)}`}>
                        <div className="font-bold">{perGame.toFixed(1)}</div>
                        <div className="mt-0.5 opacity-80">
                          {tier.icon}
                          <span className="sr-only"> {tier.label}</span>
                        </div>
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

NineCategoryRankingsTable.displayName = 'NineCategoryRankingsTable';
export default NineCategoryRankingsTable;
