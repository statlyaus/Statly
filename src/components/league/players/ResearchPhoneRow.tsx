import { useRef } from 'react';
import { BarChart3, ListPlus, Star } from 'lucide-react';

import { formatComparisonStatValue } from '@/components/draft/playerComparisonModel';
import type { PlayerGridSortKey } from '@/components/draft/PlayerGridControls';
import type { PickControls } from '@/components/draft/PlayerGridRow';
import {
  resolveTransferSourceClub,
  type ProjectedResearchPlayer,
  type StatDisplayBasis,
} from '@/components/draft/playerResearchModel';
import { phoneRow } from '@/components/players/phonePlayerRow';
import { ClubSquare } from '@/components/ui/ClubSquare';
import { badgeStyles, buttonStyles, focusInset } from '@/components/ui/controlStyles';
import { describeClubChange, describePositionChange } from '@/lib/players/positionChange';
import { getStatlyZPresentation } from '@/lib/statlyZPresentation';
import { cn } from '@/lib/utils';
import type { DraftPlayer } from '@/types/draft';
import { FANTASY_CATEGORIES, type FantasyCategoryKey } from '@/types/fantasyCategories';

/** The live draft's two-step pick, on the coach's turn: the first press arms, the second confirms. */
export interface RowPick {
  controls: PickControls;
  /** The room would take a pick right now. */
  enabled: boolean;
  pendingPlayerId: string | null;
}

const INJURY_LABEL = { out: 'Out', injured: 'Injured', questionable: 'Questionable' } as const;

interface ResearchPhoneRowProps {
  player: ProjectedResearchPlayer;
  categories: FantasyCategoryKey[];
  punted: readonly FantasyCategoryKey[];
  statBasis: StatDisplayBasis;
  sortBy: PlayerGridSortKey;
  /** The one button in the row; the player's sheet, which the row opens, has the rest. */
  action: 'queue' | 'watch' | 'compare' | { draft: RowPick };
  isQueued: boolean;
  isWatched: boolean;
  isCompared: boolean;
  actionPending: boolean;
  onInspect: (playerId: string) => void;
  onAddToQueue: (player: DraftPlayer) => void;
  onToggleWatchlist: (player: DraftPlayer) => void;
}

function DraftAction({
  player,
  controls,
  enabled,
  pendingPlayerId,
}: RowPick & { player: DraftPlayer }): React.JSX.Element {
  const draftRef = useRef<HTMLButtonElement>(null);
  const armed = controls.armedPlayerId === player.id;
  return (
    <>
      <button
        ref={draftRef}
        type="button"
        disabled={!enabled}
        aria-label={`${armed ? 'Confirm pick:' : 'Draft'} ${player.name}`}
        onClick={() => (armed ? controls.onConfirm(player) : controls.onArm(player))}
        className={cn(
          buttonStyles({ variant: 'primary', size: 'sm' }),
          'min-h-11 w-full px-1 text-xs',
          armed && 'bg-warning text-warning-foreground hover:bg-warning/90'
        )}
      >
        {pendingPlayerId === player.id ? 'Drafting' : armed ? 'Confirm' : 'Draft'}
      </button>
      {armed ? (
        <button
          type="button"
          aria-label={`Cancel pick: ${player.name}`}
          onClick={() => {
            controls.onCancel();
            draftRef.current?.focus();
          }}
          className={cn(buttonStyles({ size: 'sm' }), 'mt-2 min-h-11 w-full px-1 text-xs')}
        >
          Cancel
        </button>
      ) : null}
    </>
  );
}

export function ResearchPhoneRow({
  player,
  categories,
  punted,
  statBasis,
  sortBy,
  action,
  isQueued,
  isWatched,
  isCompared,
  actionPending,
  onInspect,
  onAddToQueue,
  onToggleWatchlist,
}: ResearchPhoneRowProps): React.JSX.Element {
  const statlyZ = getStatlyZPresentation(player);
  const { yoyZDelta: yoy, injuryStatus } = player;
  const badges = [
    describePositionChange(player.position, player.previousPosition).badgeLabel,
    describeClubChange(player.club, resolveTransferSourceClub(player))?.badgeLabel,
    injuryStatus && injuryStatus !== 'healthy' ? INJURY_LABEL[injuryStatus] : null,
    isQueued ? 'Queued' : null,
    isWatched ? 'Watchlist' : null,
    isCompared ? 'Pinned' : null,
  ].filter((label): label is string => Boolean(label));
  const statClass = (key: PlayerGridSortKey) =>
    cn(phoneRow.stat, 'tabular-nums', sortBy === key && phoneRow.ranked);

  return (
    <li className={cn(phoneRow.row, 'border-b border-border')}>
      <div className={cn(phoneRow.player, phoneRow.playerWithAction)}>
        <button
          type="button"
          onClick={() => onInspect(player.id)}
          aria-label={`${player.name}, view multi-year stats`}
          className={cn(
            'min-h-11 cursor-pointer break-words text-left text-base font-semibold leading-snug text-foreground after:absolute after:inset-0',
            focusInset
          )}
        >
          {player.name}
        </button>
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span className={badgeStyles({ size: 'xs' })}>{player.position}</span>
          <ClubSquare club={player.club} />
          {badges.map((label) => (
            <span key={label} className={badgeStyles({ tone: 'brand', size: 'xs', caps: false })}>
              {label}
            </span>
          ))}
        </div>
      </div>
      {/* Above the name's hit area, which covers the row. */}
      <div className={cn(phoneRow.action, 'z-[1] max-md:relative')}>
        {typeof action === 'object' ? (
          <DraftAction player={player} {...action.draft} />
        ) : (
          <button
            type="button"
            disabled={action === 'queue' ? actionPending || isQueued : actionPending}
            aria-pressed={
              action === 'queue' ? isQueued : action === 'watch' ? isWatched : undefined
            }
            aria-label={
              action === 'queue'
                ? `Queue ${player.name}`
                : action === 'watch'
                  ? `Watch ${player.name}`
                  : `Compare ${player.name} across seasons`
            }
            onClick={() => {
              if (action === 'queue') onAddToQueue(player);
              else if (action === 'watch') onToggleWatchlist(player);
              else onInspect(player.id);
            }}
            className={cn(buttonStyles({ size: 'sm' }), 'min-h-11 w-full gap-1 px-1 text-xs')}
          >
            {action === 'queue' ? (
              <ListPlus className="size-4" aria-hidden="true" />
            ) : action === 'watch' ? (
              <Star
                className="size-4"
                aria-hidden="true"
                fill={isWatched ? 'currentColor' : 'none'}
              />
            ) : (
              <BarChart3 className="size-4" aria-hidden="true" />
            )}
            {action === 'queue' ? 'Queue' : action === 'watch' ? 'Watch' : 'Compare'}
          </button>
        )}
      </div>
      <span data-label="Statly Z" className={cn(statClass('statlyZ'), 'max-md:order-1')}>
        {statlyZ.value}
        {statlyZ.state === 'partial' ? ' (partial)' : ''}
      </span>
      {typeof yoy === 'number' ? (
        <span data-label="YoY" className={statClass('yoy')}>
          {yoy > 0.005 ? '+' : ''}
          {Math.abs(yoy) < 0.005 ? '0.00' : yoy.toFixed(2)}
        </span>
      ) : null}
      <span data-label="GP" className={statClass('games')}>
        {player.gamesPlayed ?? '—'}
      </span>
      {player.adp ? (
        <span data-label="ADP" className={statClass('adp')}>
          {player.adp}
        </span>
      ) : null}
      {categories.map((category) => (
        <span
          key={category}
          data-label={FANTASY_CATEGORIES[category].abbrev}
          className={cn(
            statClass(`category:${category}`),
            punted.includes(category) && 'line-through max-md:text-muted-foreground'
          )}
        >
          {formatComparisonStatValue(
            (statBasis === 'totals' ? (player.seasonTotals ?? player.stats) : player.stats)?.[
              category
            ],
            category,
            statBasis
          )}
        </span>
      ))}
    </li>
  );
}
