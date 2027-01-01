'use client';

import { ChevronDown, ChevronUp } from 'lucide-react';
import { useState } from 'react';
import type React from 'react';

import { focusInset } from '@/components/ui/controlStyles';
import type { TradePlayerDto } from '@/server/leagues/trades/tradeContracts';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';
import type { LeaguePlayerStatDatasetDto } from '@/types/leaguePlayerStats';

import { TradePlayerChip } from './TradePlayerChip';
import { TradeSelectionTray } from './TradeSelectionTray';
import { TradeSquadImpact, TradeVerdictStrip } from './TradeVerdictStrip';
import {
  computeTeamCategoryRanks,
  type RankableTradeTeam,
  type TeamCategoryRank,
} from './tradeComparison';
import { applyPuntedCategories, type SquadPositionChange, type TradeVerdict } from './tradeVerdict';

export interface TradeBuildPanelProps {
  give: TradePlayerDto[];
  get: TradePlayerDto[];
  playerStats: LeaguePlayerStatDatasetDto;
  verdict: TradeVerdict;
  squadChanges: SquadPositionChange[];
  selectionComplete: boolean;
  /** Why the trade cannot be sent as it stands. */
  problem?: string | null;
  disabled: boolean;
  reviewButtonRef: React.RefObject<HTMLButtonElement | null>;
  /** Phones show the panel as a bottom sheet that starts folded to its footer. */
  sheetOpen: boolean;
  /** Optional league teams used to compute the viewer's pre-trade 1st..Nth category ranks. */
  teams?: readonly RankableTradeTeam[];
  viewerCategoryRanks?: Partial<Record<FantasyCategoryKey, TeamCategoryRank>>;
  onToggleSheet: () => void;
  onRemoveGive: (playerId: string) => void;
  onRemoveGet: (playerId: string) => void;
  onClear: () => void;
  onReview: () => void;
}

/**
 * The deal being built, beside the rosters: what you give, what you get, the verdict, the squad
 * change and Review. Sections share one label style and are split by dividers, with no boxes
 * inside the card.
 */
export function TradeBuildPanel({
  give,
  get,
  playerStats,
  verdict,
  squadChanges,
  selectionComplete,
  problem,
  disabled,
  reviewButtonRef,
  sheetOpen,
  teams,
  viewerCategoryRanks,
  onToggleSheet,
  onRemoveGive,
  onRemoveGet,
  onClear,
  onReview,
}: TradeBuildPanelProps): React.JSX.Element {
  const [puntedCategories, setPuntedCategories] = useState<FantasyCategoryKey[]>([]);
  const effectiveVerdict =
    puntedCategories.length > 0 ? applyPuntedCategories(verdict, puntedCategories) : verdict;
  const ranks =
    viewerCategoryRanks ?? (teams ? computeTeamCategoryRanks(teams, playerStats) : undefined);

  function togglePunt(category: FantasyCategoryKey): void {
    setPuntedCategories((current) =>
      current.includes(category)
        ? current.filter((item) => item !== category)
        : [...current, category]
    );
  }

  return (
    <div className="flex min-h-0 flex-col">
      <button
        type="button"
        aria-expanded={sheetOpen}
        aria-controls="trade-build-panel-body"
        onClick={onToggleSheet}
        className={`flex min-h-12 w-full items-center justify-between gap-3 px-4 text-left text-sm font-semibold text-foreground ${focusInset} lg:hidden`}
      >
        <span>
          Your trade{' '}
          <span className="font-normal text-muted-foreground">
            · give {give.length} · get {get.length}
          </span>
        </span>
        {sheetOpen ? (
          <ChevronDown aria-hidden="true" className="size-4" />
        ) : (
          <ChevronUp aria-hidden="true" className="size-4" />
        )}
      </button>

      <div
        id="trade-build-panel-body"
        className={`${sheetOpen ? 'block' : 'hidden'} min-h-0 overflow-y-auto lg:block`}
      >
        <header className="hidden h-12 items-center border-b border-border px-4 lg:flex">
          <h4 className="text-sm font-semibold text-foreground">Your trade</h4>
        </header>

        <div className="divide-y divide-border">
          <DealList
            title="You give"
            empty="Tick players on the You give tab."
            players={give}
            playerStats={playerStats}
            disabled={disabled}
            onRemove={onRemoveGive}
          />
          <DealList
            title="You get"
            empty={`Tick players on the You get tab.`}
            players={get}
            playerStats={playerStats}
            disabled={disabled}
            onRemove={onRemoveGet}
          />
          {selectionComplete ? (
            <>
              <div className="px-4 py-3">
                <TradeVerdictStrip
                  verdict={effectiveVerdict}
                  sendingLabel="You give"
                  receivingLabel="You get"
                  viewerCategoryRanks={ranks}
                  puntedCategories={puntedCategories}
                  onTogglePunt={togglePunt}
                  onResetPunts={() => setPuntedCategories([])}
                />
              </div>
              <div className="px-4 py-3">
                <TradeSquadImpact changes={squadChanges} showBasis={false} />
              </div>
              <p className="px-4 py-2.5 text-xs text-muted-foreground">
                Per-game package totals, {playerStats.context.season} season. Dual-position players
                count in both.
              </p>
            </>
          ) : null}
        </div>
      </div>

      <TradeSelectionTray
        selectedCount={give.length + get.length}
        selectionComplete={selectionComplete}
        problem={problem}
        disabled={disabled}
        reviewButtonRef={reviewButtonRef}
        onClear={onClear}
        onReview={onReview}
        verdict={effectiveVerdict}
      />
    </div>
  );
}

function DealList({
  title,
  empty,
  players,
  playerStats,
  disabled,
  onRemove,
}: {
  title: string;
  empty: string;
  players: TradePlayerDto[];
  playerStats: LeaguePlayerStatDatasetDto;
  disabled: boolean;
  onRemove: (playerId: string) => void;
}): React.JSX.Element {
  return (
    <section aria-label={title} className="min-w-0 px-4 py-3">
      <h5 className="text-sm font-semibold text-foreground">
        {title}
        {players.length > 0 ? (
          <span className="ml-1.5 font-normal tabular-nums text-muted-foreground">
            {players.length}
          </span>
        ) : null}
      </h5>
      {players.length === 0 ? (
        <p className="mt-1 text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="mt-0.5 divide-y divide-border">
          {players.map((player) => (
            <li key={player.id}>
              <TradePlayerChip
                player={player}
                playerStats={playerStats}
                bare
                onRemove={disabled ? undefined : () => onRemove(player.id)}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
