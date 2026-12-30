'use client';

import Link from 'next/link';
import { useState } from 'react';

import { NoLosersResultBadge } from '@/components/league/noLosers/NoLosersResultBadge';
import { chipStyles, textLinkStyles } from '@/components/ui/controlStyles';
import { autosubLine } from '@/lib/leagues/matchupPlayers';
import { cn } from '@/lib/utils';

import { levelRows, PLAYING_GROUND, slotLabel, type BoxScoreRow } from './boxScoreRows';
import { statKey } from './changedStats';
import { PlayerStatValue, playerStat } from './MatchupDetailCards';
import type {
  MatchupCategoryRow,
  MatchupModel,
  MatchupPlayerContribution,
  MatchupPlayerGame,
  MatchupSide,
} from './matchupTypes';
import { PlayerGameLine } from './PlayerGameLine';

/** What to say of a player with no numbers, once his game should have some. */
function noStatsLine(status: MatchupModel['status'], game?: MatchupPlayerGame): string | null {
  if (game?.state === 'BYE' || game?.state === 'ABANDONED') return null;
  if (status === 'FINAL') return 'No stats recorded';
  return game?.state === 'FINAL' || game?.state === 'RESULT_PENDING' ? 'No stats yet' : null;
}

/** A team with nobody in its lineup. `href` is where its own coach sets one. */
export function NoLineupLine({ href }: { href?: string }) {
  if (!href) return <>No lineup set for this round.</>;
  return (
    <>
      You haven’t confirmed a lineup for this round.{' '}
      <Link
        href={href}
        className={cn(textLinkStyles, 'inline-flex min-h-11 items-center decoration-current')}
      >
        Open My Team
      </Link>
    </>
  );
}

/** Player stats on a phone: one team at a time, each player with every category under the name. */
export function PhonePlayerStats({
  matchup,
  firstSide,
  unsetHrefFor,
  changed,
  timeZone,
}: {
  matchup: MatchupModel;
  firstSide: MatchupSide;
  /** Where the viewer sets this side's lineup, when it is his and still open. */
  unsetHrefFor: (side: MatchupSide) => string | undefined;
  changed: ReadonlySet<string>;
  timeZone?: string;
}) {
  // Null follows the first side, which is known only once the page has the viewer's team.
  const [picked, setPicked] = useState<MatchupSide | null>(null);
  const side = picked ?? firstSide;
  const teams = { home: matchup.homeMember, away: matchup.awayMember };
  const players = teams[side]?.players ?? [];
  const rows = levelRows(players, teams[side === 'home' ? 'away' : 'home']?.players ?? []);
  const interchange = rows.filter((row) => row.slot === 'INTERCHANGE');
  const line = (row: BoxScoreRow, index: number) => (
    <PlayerLine
      key={row.player?.playerId ?? `${row.slot}-${index}`}
      row={row}
      categories={matchup.categoryRows ?? []}
      status={matchup.status}
      changed={changed}
      timeZone={timeZone}
    />
  );

  return (
    <div className="space-y-3 md:hidden">
      <div role="group" aria-label="Team" className="grid grid-cols-2 gap-2">
        {(firstSide === 'home' ? (['home', 'away'] as const) : (['away', 'home'] as const)).map(
          (option) => (
            <button
              key={option}
              type="button"
              aria-pressed={option === side}
              onClick={() => setPicked(option)}
              className={cn(
                chipStyles({ picked: option === side }),
                'min-w-0 justify-center px-2 py-1 text-center leading-tight'
              )}
            >
              <span className="min-w-0 break-words">
                {teams[option]?.teamName ?? (option === 'home' ? 'Home' : 'Away')}
              </span>
            </button>
          )
        )}
      </div>
      <div className="-mx-4 border-t border-border">
        {players.length ? (
          <>
            <ul className="divide-y divide-border">
              {rows.filter((row) => row.slot !== 'INTERCHANGE').map(line)}
            </ul>
            {interchange.length ? (
              <>
                <p className="border-y border-border bg-muted px-4 py-2 text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">Interchange</span> Doesn’t count
                  towards the total
                </p>
                <ul className="divide-y divide-border">{interchange.map(line)}</ul>
              </>
            ) : null}
          </>
        ) : (
          <p className="px-4 pt-4 text-sm text-muted-foreground">
            <NoLineupLine href={unsetHrefFor(side)} />
          </p>
        )}
      </div>
    </div>
  );
}

function PlayerLine({
  row: { slot, player },
  categories,
  status,
  changed,
  timeZone,
}: {
  row: BoxScoreRow;
  categories: readonly MatchupCategoryRow[];
  status: MatchupModel['status'];
  changed: ReadonlySet<string>;
  timeZone?: string;
}) {
  const hasStats =
    player !== null && categories.some((category) => playerStat(player, category).hasValue);
  const noStats = player && !hasStats ? noStatsLine(status, player.game) : null;
  return (
    <li
      className={cn(
        'flex min-h-11 items-baseline gap-2 px-4 py-2 text-sm',
        player?.game?.state === 'IN_PROGRESS' && PLAYING_GROUND
      )}
    >
      <span className="w-8 shrink-0 font-display text-[0.6875rem] font-bold text-muted-foreground">
        {slotLabel(slot)}
      </span>
      {player ? (
        <div className="min-w-0 flex-1">
          <p className="break-words">
            <Link
              href={`/players/${encodeURIComponent(player.playerId)}`}
              className={textLinkStyles}
            >
              {player.name}
            </Link>
            {player.position === slot ? null : (
              <span className="text-xs text-muted-foreground"> {player.position}</span>
            )}
          </p>
          <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            <PlayerGameLine club={player.club} game={player.game} timeZone={timeZone} />
            {player.autosub ? (
              <span>{autosubLine(player.autosub)}</span>
            ) : noStats ? (
              <span>{noStats}</span>
            ) : null}
            {player.noLosers ? <NoLosersResultBadge result={player.noLosers} /> : null}
          </div>
          {hasStats ? (
            <PlayerStatPairs player={player} categories={categories} changed={changed} />
          ) : null}
        </div>
      ) : (
        <span className="text-muted-foreground">No player</span>
      )}
    </li>
  );
}

function PlayerStatPairs({
  player,
  categories,
  changed,
}: {
  player: MatchupPlayerContribution;
  categories: readonly MatchupCategoryRow[];
  changed: ReadonlySet<string>;
}) {
  return (
    <dl className="mt-1 flex flex-wrap gap-x-1 gap-y-1 text-[0.8125rem] leading-5">
      {categories.map((category) => {
        const isChanged = changed.has(statKey(player.playerId, category.category));
        return (
          // One width keeps each category in the same place from player to player.
          <div
            key={category.category}
            className={cn(
              'flex min-w-[3.125rem] items-baseline gap-1',
              isChanged && 'bg-accent text-accent-foreground'
            )}
          >
            <dt className={isChanged ? undefined : 'text-muted-foreground'}>
              <abbr title={category.label} className="no-underline">
                {category.shortLabel}
              </abbr>
            </dt>
            <dd
              className={cn(
                'tabular-nums',
                isChanged ? 'font-bold' : 'font-semibold text-foreground'
              )}
            >
              <PlayerStatValue
                player={player}
                category={category}
                changed={isChanged}
                rawClassName="ml-1 text-xs"
              />
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
