import type { ReactNode } from 'react';

import type { PlayerGridFilters } from '@/components/draft/PlayerGrid';
import type { PlayerGridSortKey } from '@/components/draft/PlayerGridControls';
import {
  formatSeasonOptionLabel,
  OWNERSHIP_OPTIONS,
  type OwnershipFilter,
  type ShortlistFilter,
} from '@/components/draft/playerResearchModel';
import { categoryOptionLabel, ReverseOrderChip } from '@/components/players/PhoneFilters';
import { disclosureSummary } from '@/components/ui/Disclosure';
import {
  buttonStyles,
  chipStyles,
  fieldLabelStyles,
  fieldStyles,
} from '@/components/ui/controlStyles';
import type { PlayerMovementFilter } from '@/lib/players/positionChange';
import type { ByeRoundFilter } from '@/lib/players/positionalVorp';
import { cn } from '@/lib/utils';
import { FANTASY_CATEGORIES, type FantasyCategoryKey } from '@/types/fantasyCategories';

import type { ResearchPhoneListState } from './useResearchPhoneList';

const MIN_GAMES = [0, 5, 10, 15, 18];
const WIDE = 'min-[360px]:col-span-2';

function Choice({
  label,
  value,
  onChange,
  className,
  children,
}: {
  label: string;
  value: string | number;
  onChange: (value: string) => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={cn(fieldLabelStyles, 'min-w-0', className)}>
      <span>{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={cn(fieldStyles(), 'px-2')}
      >
        {children}
      </select>
    </label>
  );
}

/** Every filter of the player grid except the search, one under another. */
export function ResearchPhoneFilters({
  id,
  list,
  filters,
  categories,
  referenceYear,
  canManageShortlist,
  canManageQueue,
}: {
  id: string;
  list: ResearchPhoneListState;
  filters: PlayerGridFilters;
  categories: FantasyCategoryKey[];
  referenceYear?: number | null;
  canManageShortlist?: boolean;
  canManageQueue?: boolean;
}): React.JSX.Element {
  const { statSeasons = [] } = filters;
  const lastCategoryKept = list.punted.length >= categories.length - 1;

  return (
    <div id={id} className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
      <div className={cn('flex gap-2', WIDE)} role="group" aria-label="Stat display basis">
        {(['perGame', 'totals'] as const).map((basis) => (
          <button
            key={basis}
            type="button"
            aria-pressed={list.statBasis === basis}
            onClick={() => list.setStatBasis(basis)}
            className={cn(
              chipStyles({ picked: list.statBasis === basis }),
              'flex-1 justify-center px-3'
            )}
          >
            {basis === 'perGame' ? 'Per game' : 'Season totals'}
          </button>
        ))}
      </div>
      {statSeasons.length > 0 ? (
        <Choice
          label="Stats season"
          value={list.season ?? ''}
          onChange={(value) => list.changeSeason(Number(value))}
        >
          {statSeasons.map((season) => (
            <option key={season} value={season}>
              {formatSeasonOptionLabel(season, referenceYear ?? statSeasons[0])}
            </option>
          ))}
        </Choice>
      ) : null}
      <Choice
        label="Minimum games"
        value={list.minGames}
        onChange={(value) => list.setMinGames(Number(value))}
      >
        {MIN_GAMES.map((games) => (
          <option key={games} value={games}>
            {games === 0 ? 'Any' : `${games}+ games`}
          </option>
        ))}
      </Choice>
      <div className={cn('flex items-end gap-3', WIDE)}>
        <Choice
          label="Sort by"
          value={filters.sortBy}
          onChange={(value) => list.changeSort(value as PlayerGridSortKey)}
          className="flex-1"
        >
          <option value="statlyZ">Statly Z</option>
          <option value="vorp">VORP (scarcity)</option>
          <option value="yoy">YoY Z trend</option>
          <option value="games">Games played</option>
          <option value="tog">Time on ground</option>
          <option value="adp">ADP</option>
          <option value="adpDelta">ADP value</option>
          <option value="name">Name</option>
          <option value="position">Position</option>
          <option value="club">Club</option>
          {categories.map((category) => (
            <option key={category} value={`category:${category}`}>
              {categoryOptionLabel(category)}
            </option>
          ))}
        </Choice>
        <ReverseOrderChip reversed={list.reversed} onToggle={list.toggleReversed} />
      </div>
      <Choice
        label="Position"
        value={filters.positionFilter}
        onChange={filters.onPositionFilterChange}
        className={WIDE}
      >
        {filters.availablePositions.map((position) => (
          <option key={position} value={position}>
            {position === 'ALL'
              ? 'All positions'
              : position === 'DPP'
                ? 'Dual-position (DPP)'
                : position}
          </option>
        ))}
      </Choice>
      <Choice label="AFL club" value={list.club} onChange={list.setClub} className={WIDE}>
        <option value="ALL">All clubs</option>
        {list.clubs.map((club) => (
          <option key={club} value={club}>
            {club}
          </option>
        ))}
      </Choice>
      <Choice
        label="Role changes"
        value={list.movement}
        onChange={(value) => list.setMovement(value as PlayerMovementFilter)}
        className={WIDE}
      >
        <option value="ALL">All roles and clubs</option>
        <option value="POSITION_CHANGE">Position changes</option>
        <option value="GAINED_DPP">Gained dual position (DPP)</option>
        <option value="GAINED_DEF">New DEF eligibility</option>
        <option value="GAINED_MID">New MID eligibility</option>
        <option value="GAINED_RUC">New RUC eligibility</option>
        <option value="GAINED_FWD">New FWD eligibility</option>
        <option value="CLUB_CHANGE">Changed AFL club</option>
      </Choice>
      {list.byeRounds.length > 0 ? (
        <Choice
          label="Bye round"
          value={list.bye}
          onChange={(value) => list.setBye(value as ByeRoundFilter)}
          className={WIDE}
        >
          <option value="ALL">All bye rounds</option>
          {list.byeRounds.map((round) => (
            <option key={`avoid-${round}`} value={`AVOID_R${round}`}>
              Avoid R{round} bye
            </option>
          ))}
          {list.byeRounds.map((round) => (
            <option key={`only-${round}`} value={`ONLY_R${round}`}>
              R{round} bye only
            </option>
          ))}
        </Choice>
      ) : null}
      {filters.onOwnershipFilterChange ? (
        <Choice
          label="Ownership"
          value={filters.ownershipFilter ?? 'ALL'}
          onChange={(value) => filters.onOwnershipFilterChange?.(value as OwnershipFilter)}
          className={WIDE}
        >
          {OWNERSHIP_OPTIONS.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Choice>
      ) : null}
      <Choice
        label="Shortlist"
        value={list.shortlist}
        onChange={(value) => list.setShortlist(value as ShortlistFilter)}
        className={WIDE}
      >
        <option value="ALL">
          {filters.onOwnershipFilterChange ? 'All players' : 'All available players'}
        </option>
        {canManageShortlist ? <option value="WATCHLIST">Watchlist only</option> : null}
        {canManageQueue ? <option value="QUEUED">Pre-draft queue only</option> : null}
        <option value="HEALTHY">Healthy only</option>
      </Choice>
      {categories.length > 1 ? (
        <details className={WIDE}>
          <summary className={cn(disclosureSummary, 'text-sm font-semibold text-foreground')}>
            What-if category punts
            {list.punted.length > 0 ? ` (${list.punted.length} punted)` : ''}
          </summary>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {categories.map((category) => {
              const { abbrev, label } = FANTASY_CATEGORIES[category];
              const isPunted = list.punted.includes(category);
              return (
                <button
                  key={category}
                  type="button"
                  aria-pressed={isPunted}
                  aria-label={`${abbrev}, punt ${label.toLowerCase()}`}
                  disabled={!isPunted && lastCategoryKept}
                  onClick={() => list.togglePunt(category)}
                  className={cn(
                    chipStyles({ picked: isPunted }),
                    'min-w-11 justify-center px-3 disabled:cursor-not-allowed disabled:border-dashed disabled:border-muted-foreground disabled:bg-transparent disabled:text-muted-foreground'
                  )}
                >
                  <span className={isPunted ? 'line-through' : ''}>{abbrev}</span>
                </button>
              );
            })}
            {lastCategoryKept ? (
              <span className="text-xs text-muted-foreground">
                Keep at least one category active.
              </span>
            ) : null}
            {list.punted.length > 0 ? (
              <button
                type="button"
                onClick={list.resetPunts}
                className={buttonStyles({ variant: 'ghost' })}
              >
                Reset punts
              </button>
            ) : null}
          </div>
        </details>
      ) : null}
      {list.setCount > 0 ? (
        <button
          type="button"
          onClick={list.reset}
          className={buttonStyles({ className: `justify-self-start ${WIDE}` })}
        >
          Reset filters
        </button>
      ) : null}
    </div>
  );
}
