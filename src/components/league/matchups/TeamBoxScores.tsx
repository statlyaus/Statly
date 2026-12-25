import { ArrowDown } from 'lucide-react';

import { NoLosersResultBadge } from '@/components/league/noLosers/NoLosersResultBadge';
import { focusOutline, tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import { formatCategoryValue } from '@/types/fantasyCategories';

import { statKey } from './changedStats';
import { PlayerCategoryCell } from './MatchupDetailCards';
import type { MatchupCategoryRow, MatchupModel, MatchupPlayerContribution } from './matchupTypes';
import { PlayerGameLine } from './PlayerGameLine';

const SLOT_LABELS: Record<string, string> = { INTERCHANGE: 'INT', BENCH: 'BN' };
/** Two tables of nine categories fit beside each other on a 1280px screen; more do not. */
const SIDE_BY_SIDE_CATEGORIES = 9;

interface BoxScoreRow {
  slot: string;
  /** Null keeps the row level with the other team's player in the same position. */
  player: MatchupPlayerContribution | null;
}

/** A team's rows, with an empty row wherever only the other team has a player in the position. */
export function levelRows(
  players: readonly MatchupPlayerContribution[],
  opponents: readonly MatchupPlayerContribution[]
): BoxScoreRow[] {
  const slots = [...new Set([...players, ...opponents].map((player) => player.slot))];
  const order = ['DEF', 'MID', 'RUC', 'FWD', 'UTIL', 'INTERCHANGE', 'BENCH'];
  slots.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return slots.flatMap((slot) => {
    const own = players.filter((player) => player.slot === slot);
    const length = Math.max(own.length, opponents.filter((player) => player.slot === slot).length);
    return Array.from({ length }, (_, index) => ({ slot, player: own[index] ?? null }));
  });
}

export function TeamBoxScores({
  matchup,
  isViewer,
  changed,
  timeZone,
}: {
  matchup: MatchupModel;
  /** The viewer plays in it, so he can set a missing lineup. */
  isViewer: boolean;
  changed: ReadonlySet<string>;
  timeZone?: string;
}) {
  const homePlayers = matchup.homeMember?.players ?? [];
  const awayPlayers = matchup.awayMember?.players ?? [];

  if (!homePlayers.length && !awayPlayers.length && matchup.status === 'FINAL') {
    return (
      <p className="border border-border bg-card px-4 py-5 text-sm text-muted-foreground">
        No players were recorded for this matchup.
      </p>
    );
  }

  if (!homePlayers.length && !awayPlayers.length && !isViewer) {
    return (
      <p className="border border-border bg-card px-4 py-5 text-sm text-muted-foreground">
        Neither team has set a lineup yet.
      </p>
    );
  }

  if (!homePlayers.length && !awayPlayers.length) {
    return (
      <div className="border border-border bg-card px-4 py-5 text-sm text-muted-foreground">
        <div className="font-semibold text-foreground">Set your lineup</div>
        <p className="mt-1">
          No players are set for this matchup yet. Open the My Team tab to pick your lineup.
        </p>
      </div>
    );
  }

  const sideBySide = (matchup.categoryRows?.length ?? 0) <= SIDE_BY_SIDE_CATEGORIES;
  return (
    <div className="@container space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="heading-card text-foreground">Player stats · Round {matchup.round ?? ''}</h3>
        <p className="text-xs text-muted-foreground">
          {changed.size
            ? 'Shaded numbers changed in the last update.'
            : matchup.status === 'FINAL'
              ? null
              : 'A player’s stats arrive after his game ends.'}
        </p>
      </div>
      <div className={cn('grid gap-4', sideBySide && '@min-[72rem]:grid-cols-2')}>
        {(['home', 'away'] as const).map((side) => (
          <TeamBoxScoreTable
            key={side}
            matchup={matchup}
            side={side}
            sideBySide={sideBySide}
            changed={changed}
            timeZone={timeZone}
          />
        ))}
      </div>
    </div>
  );
}

function TeamBoxScoreTable({
  matchup,
  side,
  sideBySide,
  changed,
  timeZone,
}: {
  matchup: MatchupModel;
  side: 'home' | 'away';
  sideBySide: boolean;
  changed: ReadonlySet<string>;
  timeZone?: string;
}) {
  const [team, opponent] =
    side === 'home'
      ? [matchup.homeMember, matchup.awayMember]
      : [matchup.awayMember, matchup.homeMember];
  const players = team?.players ?? [];
  const categories = matchup.categoryRows ?? [];
  const teamName = team?.teamName ?? (side === 'home' ? 'Home' : 'Away');
  const rows = levelRows(players, opponent?.players ?? []);
  const counted = rows.filter((row) => row.slot !== 'INTERCHANGE');
  const interchange = rows.filter((row) => row.slot === 'INTERCHANGE');
  const bodyRow = (row: BoxScoreRow, index: number) => (
    <PlayerRow
      key={row.player?.playerId ?? `${row.slot}-${index}`}
      row={row}
      categories={categories}
      changed={changed}
      timeZone={timeZone}
    />
  );

  return (
    // From 40rem a table fits without scrolling sideways, so its head can stick to the page. On a
    // narrower screen it scrolls, so the region takes focus for keyboard scrolling.
    <div
      role="region"
      aria-label={`${teamName} player stats`}
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- A wide table needs a keyboard-scroll target.
      tabIndex={0}
      className={cn(
        tableStyles.frame,
        'relative min-w-0',
        focusOutline,
        '@min-[40rem]:overflow-visible'
      )}
    >
      <table
        className={cn(tableStyles.table, 'min-w-[32rem]', sideBySide && '@min-[72rem]:min-w-0')}
        aria-label={`${teamName} box score`}
      >
        <thead
          className={cn(
            'sticky top-0 z-20 bg-card',
            // Below the site header, which is 4rem tall.
            '@min-[40rem]:top-16'
          )}
        >
          <tr>
            <th
              scope="col"
              className={cn(tableStyles.th, 'sticky left-0 z-10 w-10 bg-card pr-1 pl-2')}
            >
              <abbr title="Position" className="no-underline">
                Pos
              </abbr>
            </th>
            <th
              scope="col"
              className={cn(tableStyles.th, 'sticky left-10 z-10 min-w-36 bg-card px-2')}
            >
              Player
            </th>
            {categories.map((row) => (
              <th
                key={row.category}
                scope="col"
                className={cn(tableStyles.th, tableStyles.number, 'w-8 min-w-8 px-1 last:pr-2')}
              >
                <abbr title={row.label} className="no-underline">
                  {row.shortLabel}
                </abbr>
                {row.direction === 'LOW_WINS' ? (
                  <>
                    <ArrowDown aria-hidden="true" className="ml-0.5 inline size-3" />
                    <span className="sr-only"> lower wins</span>
                  </>
                ) : null}
              </th>
            ))}
          </tr>
          <tr className="*:shadow-[inset_0_-1px_0_0_var(--foreground)]">
            <th
              scope="row"
              colSpan={2}
              className={cn(
                tableStyles.td,
                'sticky left-0 z-10 bg-card px-2 text-left font-display font-bold text-foreground'
              )}
            >
              {teamName}
              <span className="sr-only"> Team total</span>
            </th>
            {categories.map((row) => (
              <TotalCell
                key={row.category}
                row={row}
                side={side}
                changed={changed.has(statKey(side, row.category))}
              />
            ))}
          </tr>
        </thead>
        {players.length ? (
          <>
            <tbody>{counted.map(bodyRow)}</tbody>
            {interchange.length ? (
              <tbody>
                <tr className="border-b border-border bg-muted">
                  <th
                    scope="rowgroup"
                    colSpan={categories.length + 2}
                    className={cn(tableStyles.td, 'px-2 py-2 text-left text-xs font-normal')}
                  >
                    <span className="font-semibold text-foreground">Interchange</span>{' '}
                    <span className="text-muted-foreground">Doesn’t count towards the total</span>
                  </th>
                </tr>
                {interchange.map(bodyRow)}
              </tbody>
            ) : null}
          </>
        ) : (
          <tbody>
            <tr>
              <td
                colSpan={categories.length + 2}
                className={cn(tableStyles.td, 'px-2 py-4 text-muted-foreground')}
              >
                No lineup set for this round.
              </td>
            </tr>
          </tbody>
        )}
      </table>
    </div>
  );
}

function TotalCell({
  row,
  side,
  changed,
}: {
  row: MatchupCategoryRow;
  side: 'home' | 'away';
  changed: boolean;
}) {
  const leads = row.winner === side;
  return (
    <td
      className={cn(
        tableStyles.td,
        tableStyles.number,
        'px-1 text-base last:pr-2',
        leads ? 'font-bold' : 'text-muted-foreground',
        leads && (side === 'home' ? 'text-primary' : 'text-foreground'),
        changed && 'bg-accent'
      )}
    >
      {formatCategoryValue(side === 'home' ? row.homeValue : row.awayValue, row.category)}
      {changed ? <span className="sr-only"> (changed)</span> : null}
    </td>
  );
}

function PlayerRow({
  row: { slot, player },
  categories,
  changed,
  timeZone,
}: {
  row: BoxScoreRow;
  categories: readonly MatchupCategoryRow[];
  changed: ReadonlySet<string>;
  timeZone?: string;
}) {
  const playing = player?.game?.state === 'IN_PROGRESS';
  // Opaque, because the pinned cells sit over the numbers; paler than a changed number's fill.
  const ground = playing ? 'bg-[color-mix(in_oklab,var(--accent)_40%,var(--card))]' : 'bg-card';
  return (
    <tr className={cn(tableStyles.row, 'h-14', ground)}>
      <td
        className={cn(
          tableStyles.td,
          'sticky left-0 z-10 py-2 pr-1 pl-2 font-display text-[0.6875rem] font-bold text-muted-foreground',
          ground
        )}
      >
        {SLOT_LABELS[slot] ?? slot}
      </td>
      {player ? (
        <>
          <th
            scope="row"
            className={cn(
              tableStyles.td,
              'sticky left-10 z-10 py-2 pr-1 pl-2 text-left font-normal',
              ground
            )}
          >
            <span className="font-semibold text-foreground">{player.name}</span>
            {player.position === slot ? null : (
              <span className="text-xs text-muted-foreground"> {player.position}</span>
            )}
            <PlayerGameLine club={player.club} game={player.game} timeZone={timeZone} />
            {player.noLosers ? <NoLosersResultBadge result={player.noLosers} /> : null}
          </th>
          {categories.map((category) => (
            <PlayerCategoryCell
              key={category.category}
              player={player}
              category={category}
              changed={changed.has(statKey(player.playerId, category.category))}
            />
          ))}
        </>
      ) : (
        <td
          colSpan={categories.length + 1}
          className={cn(tableStyles.td, 'px-2 py-2 text-muted-foreground')}
        >
          No player
        </td>
      )}
    </tr>
  );
}
