'use client';

import Link from 'next/link';

import { ClubSquare } from '@/components/ui/ClubSquare';
import { SketchJumper } from '@/components/ui/SketchJumper';
import { textLinkStyles } from '@/components/ui/controlStyles';
import { ordinal } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type { TeamInsights } from '@/server/leagues/teamInsights';
import type { LeagueCategoryColumnDto } from '@/types/leaguePlayerStats';

import { FlagBadge } from './FieldToken';
import type { TokenView } from './lineupFieldTokens';
import { formatStat, type SquadPlayer } from './myTeamHelpers';
import { OpponentText } from './MyTeamTableParts';

const card = 'overflow-hidden border border-border bg-card';

/** The player last pressed: their season averages and what can be done with them. */
export function PlayerCard({
  player,
  place,
  locked,
  action,
  note,
  hint,
  statColumns,
  stats,
}: {
  player: SquadPlayer | undefined;
  /** Their spot, or the empty spot being filled. */
  place: string;
  locked: boolean;
  action: React.ReactNode;
  /** Whether they came on or off as an autosub. */
  note?: string;
  /** What to press next, while a player is being moved. */
  hint: string | null;
  statColumns: readonly LeagueCategoryColumnDto[];
  stats: Partial<Record<string, number | null>> | undefined;
}): React.JSX.Element {
  return (
    <section aria-label="Selected player" className={card}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-4 sm:px-5">
        {player ? (
          <>
            <SketchJumper club={player.club} className="w-11" />
            <div className="min-w-0 flex-1 basis-40">
              <h3 className="heading-card break-words text-foreground">
                <Link
                  href={`/players/${encodeURIComponent(player.playerId)}`}
                  className={textLinkStyles}
                >
                  {player.name}
                </Link>
              </h3>
              <p className="text-sm text-muted-foreground *:align-top">
                {player.club ? <ClubSquare club={player.club} /> : null}
                {' · '}
                {place}
                {' · '}
                <OpponentText player={player} locked={locked} />
              </p>
              {player.injury || player.departed || note ? (
                <p className="text-sm text-foreground">
                  {[player.injury?.label, player.departed ? 'Left squad' : null, note]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              ) : null}
            </div>
          </>
        ) : (
          <h3 className="heading-card min-w-0 flex-1 text-foreground">{place} is empty</h3>
        )}
        {action ? <div className="ml-auto shrink-0">{action}</div> : null}
      </div>
      <p
        aria-live="polite"
        className={cn('px-4 pb-4 text-sm font-semibold text-foreground sm:px-5', !hint && 'hidden')}
      >
        {hint}
      </p>
      {player && statColumns.length > 0 ? (
        <dl
          aria-label={`${player.name}, season averages per game`}
          className="grid grid-cols-3 gap-x-4 gap-y-3 border-t border-border px-4 py-4 sm:px-5"
        >
          {statColumns.map((column) => {
            const value = stats?.[column.key];
            return (
              <div key={column.key} className="flex flex-col-reverse justify-end">
                <dt className="text-xs text-muted-foreground">{column.label}</dt>
                <dd className="font-display text-xl font-bold leading-tight tabular-nums text-foreground">
                  {typeof value === 'number' ? (
                    formatStat(value)
                  ) : (
                    <span className="sr-only">No average yet</span>
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
      ) : null}
    </section>
  );
}

export interface RailRow {
  view: TokenView;
  player: SquadPlayer | undefined;
  /** What the row says before the player's game: their position, or nothing for an empty spot. */
  place: string;
  action: React.ReactNode;
}

/** Players who are not on the ground: utility, interchange and bench. */
export function RosterCard({
  title,
  note,
  rows,
  empty,
  moving,
}: {
  title: string;
  note: string;
  rows: readonly RailRow[];
  empty?: string;
  moving: boolean;
}): React.JSX.Element | null {
  if (rows.length === 0 && !empty) return null;
  return (
    <section aria-label={title} className={cn(card, 'flex flex-col', rows.length > 2 && 'xl:grow')}>
      <CardHead title={title} note={note} />
      {rows.length === 0 ? (
        <p className="px-4 py-3 text-sm text-muted-foreground sm:px-5">{empty}</p>
      ) : (
        <ul className="grid grow auto-rows-fr divide-y divide-border">
          {rows.map(({ view, player, place, action }) => {
            const shown = view.selected || view.focused;
            return (
              <li
                key={view.key}
                className={cn(
                  'relative flex min-h-14 items-center gap-3.5 px-4 py-1.5 sm:px-5',
                  shown && 'bg-accent'
                )}
              >
                <span
                  className={cn(
                    'w-7 shrink-0',
                    moving && !view.target && !view.selected && 'opacity-50'
                  )}
                >
                  {player ? (
                    <SketchJumper key={player.playerId} club={player.club} className="w-7" />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="block size-7 rounded-full border-2 border-dashed border-input"
                    />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-x-1.5">
                    {/* The name is the button, and its press area is the whole row. */}
                    <button
                      type="button"
                      aria-label={view.label}
                      aria-pressed={shown}
                      disabled={view.disabled}
                      onClick={view.onClick}
                      className="text-left text-[0.9375rem] font-semibold text-foreground outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring focus-visible:after:outline-solid"
                    >
                      {player?.name ?? 'Empty'}
                    </button>
                    <FlagBadge flag={view.flag} />
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {place}
                    {player ? (
                      <>
                        {' · '}
                        <OpponentText player={player} locked={view.locked} />
                      </>
                    ) : null}
                  </p>
                </div>
                {action && !shown ? <div className="relative z-10 shrink-0">{action}</div> : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Where the team ranks in each category: a block for every team it is level with or ahead of. */
export function StrengthsCard({
  strengths,
  wide = false,
}: {
  strengths: NonNullable<TeamInsights['strengths']>;
  /** Across the page, so the categories run in three columns. */
  wide?: boolean;
}): React.JSX.Element {
  const { teamCount, provisional, categories } = strengths;
  return (
    <section
      aria-label="Strengths"
      className={cn(card, 'flex flex-col max-xl:order-last xl:grow', wide && 'xl:col-span-2')}
    >
      <CardHead
        title="Strengths"
        note={
          provisional
            ? `Rank of ${teamCount}, on last season’s averages`
            : `Rank of ${teamCount} in the league`
        }
      />
      <ul
        className={cn(
          'grid grow content-around gap-y-2 px-4 py-3 sm:px-5',
          wide && 'xl:grid-cols-3 xl:gap-x-12'
        )}
      >
        {categories.map(({ key, label, rank }) => (
          <li
            key={key}
            className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2.25rem] items-center gap-3.5 text-sm text-foreground"
          >
            <span>{label}</span>
            <span aria-hidden="true" className="flex h-2.5 gap-[3px]">
              {Array.from({ length: teamCount }, (_, index) => (
                <span
                  key={index}
                  className={cn('flex-1', index <= teamCount - rank ? 'bg-primary' : 'bg-muted')}
                />
              ))}
            </span>
            <span className="text-right font-bold">{ordinal(rank)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function CardHead({ title, note }: { title: string; note: string }): React.JSX.Element {
  return (
    <header className="flex min-h-[3.25rem] flex-wrap items-center justify-between gap-x-3 border-b border-border px-4 py-2 sm:px-5">
      <h3 className="heading-card text-foreground">{title}</h3>
      <p className="text-xs text-muted-foreground">{note}</p>
    </header>
  );
}
