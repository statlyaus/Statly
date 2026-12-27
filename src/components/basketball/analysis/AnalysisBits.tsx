/**
 * Small presentational pieces shared by the basketball analysis pages (Players, Matchup, Pickups,
 * Trade). Server-safe: no hooks, tokens only, and every status carries a letter or word.
 */

import Link from 'next/link';
import type { ReactNode } from 'react';

import {
  alertStyles,
  badgeStyles,
  buttonStyles,
  focusInset,
  focusOutline,
  resultTone,
} from '@/components/ui/controlStyles';
import type {
  PlayerOwner,
  PoolPlayer,
  PoolPlayerInjury,
} from '@/server/basketball/readModels/playerPool';

import { formatAge, formatGameDate } from './format';
import type { SortState } from './searchParams';

export function PageHeading({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}): React.JSX.Element {
  return (
    <header className="space-y-1">
      <h1 className="heading-section text-foreground">{title}</h1>
      <p className="max-w-3xl text-sm text-muted-foreground">{children}</p>
    </header>
  );
}

/** The collapsible plain-language method note every analysis page carries. */
export function HowCalculated({ children }: { children: ReactNode }): React.JSX.Element {
  return (
    <details className="group border border-border bg-card text-sm">
      <summary
        className={`flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 font-semibold text-foreground ${focusInset}`}
      >
        How this is calculated
        <span aria-hidden="true" className="text-muted-foreground group-open:rotate-180">
          ▾
        </span>
      </summary>
      <div className="space-y-2 border-t border-border px-4 py-3 text-muted-foreground [&_strong]:text-foreground">
        {children}
      </div>
    </details>
  );
}

const STALE_HOURS = 24;

/** Shown only when the latest successful box-score ingest is over a day old (or never ran). */
export function StaleStatsNotice({
  updatedAt,
  now,
}: {
  updatedAt: string | null;
  now: Date;
}): React.JSX.Element | null {
  if (updatedAt && now.getTime() - new Date(updatedAt).getTime() < STALE_HOURS * 3_600_000) {
    return null;
  }
  return (
    <p role="status" className={alertStyles({ tone: 'deadline', className: 'px-3 py-2 text-sm' })}>
      {updatedAt
        ? `NBA stats last updated ${formatAge(updatedAt, now)}. Numbers may be behind.`
        : 'NBA stats have not been updated by the scheduled job yet. Numbers may be behind.'}
    </p>
  );
}

export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: { href: string; label: string };
}): React.JSX.Element {
  return (
    <div className="border border-border bg-card px-4 py-8 text-center">
      <p className="font-semibold text-foreground">{title}</p>
      {children ? <p className="mt-1 text-sm text-muted-foreground">{children}</p> : null}
      {action ? (
        <Link
          href={action.href}
          className={buttonStyles({ variant: 'primary', className: 'mt-4' })}
        >
          {action.label}
        </Link>
      ) : null}
    </div>
  );
}

/**
 * OUT or DTD; "OUT · season" for a season-ending injury, and "old" when the report is over a day
 * old (it is still used).
 */
export function InjuryBadge({
  injury,
  seasonEnding = false,
  stale = false,
}: {
  injury: PoolPlayerInjury | null;
  seasonEnding?: boolean;
  stale?: boolean;
}): React.JSX.Element | null {
  if (!injury) return null;
  const out = injury.status === 'OUT';
  const when = seasonEnding
    ? ', out for the season'
    : injury.expectedReturnOn
      ? `, back ${formatGameDate(injury.expectedReturnOn)}`
      : '';
  const old = stale ? ' (injury report over a day old)' : '';
  return (
    <span
      className={badgeStyles({ tone: out ? 'neutral' : 'warning', size: 'xs' })}
      title={`${injury.detail ?? (out ? 'Out' : 'Day-to-day')}${when}${old}`}
    >
      {out ? 'OUT' : 'DTD'}
      {seasonEnding ? ' · season' : ''}
      {stale ? ' · old' : ''}
      <span className="sr-only">
        {out ? ' ruled out' : ' day-to-day'}
        {injury.detail ? `: ${injury.detail}` : ''}
        {when}
        {old}
      </span>
    </span>
  );
}

/** A player's name over his team and positions, with his injury status (or `children`) beside them. */
export function PlayerNameLines({
  player,
  children = <InjuryBadge injury={player.injury} />,
}: {
  player: Pick<PoolPlayer, 'fullName' | 'teamCode' | 'positions' | 'injury'>;
  children?: ReactNode;
}): React.JSX.Element {
  return (
    <>
      <span className="block truncate font-semibold text-foreground">{player.fullName}</span>
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <span className="truncate">
          {player.teamCode ?? 'No team'} · {player.positions.join('/') || '–'}
        </span>
        {children}
      </span>
    </>
  );
}

export function OwnerLabel({ owner }: { owner: PlayerOwner }): React.JSX.Element {
  switch (owner.kind) {
    case 'MINE':
      return <span className={badgeStyles({ tone: 'brand', size: 'xs' })}>You</span>;
    case 'OPPONENT':
      return (
        <span
          className={`${badgeStyles({ tone: 'neutral', size: 'xs', caps: false })} min-w-0 max-w-full`}
          title={`This week's opponent: ${owner.teamName}`}
        >
          <span className="min-w-0 truncate">Opp · {owner.teamName}</span>
        </span>
      );
    case 'TEAM':
      return <span className="truncate text-xs text-foreground">{owner.teamName}</span>;
    case 'ELSEWHERE':
      return <span className="text-xs text-muted-foreground">Taken</span>;
    case 'FREE_AGENT':
      return <span className={badgeStyles({ tone: 'brand', size: 'xs' })}>FA</span>;
  }
}

export type Call = 'WIN' | 'LOSS' | 'TOSS_UP';

const CALL_STYLE: Record<Call, { letter: string; label: string; className: string }> = {
  WIN: { letter: 'W', label: 'win', className: resultTone.win },
  LOSS: { letter: 'L', label: 'loss', className: resultTone.loss },
  TOSS_UP: {
    letter: 'T',
    label: 'toss-up',
    className: resultTone.draw,
  },
};

/** W, L or T on its result token. */
export function CallChip({
  call,
  className = '',
}: {
  call: Call;
  className?: string;
}): React.JSX.Element {
  const style = CALL_STYLE[call];
  return (
    <span
      className={`inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-xs font-bold ${style.className} ${className}`}
    >
      <span aria-hidden="true">{style.letter}</span>
      <span className="sr-only">{style.label}</span>
    </span>
  );
}

const Z_HEAT = [
  { min: 2, className: 'bg-primary/30' },
  { min: 1, className: 'bg-primary/20' },
  { min: 0.5, className: 'bg-primary/10' },
  { min: -0.5, className: '' },
  { min: -1, className: 'bg-foreground/10' },
  { min: -2, className: 'bg-foreground/20' },
  { min: -Infinity, className: 'bg-foreground/30' },
] as const;

/** Background tint for a z-score; the signed number is always printed alongside. */
export function zHeatClass(z: number): string {
  return Z_HEAT.find((band) => z >= band.min)?.className ?? '';
}

/** A column header that sorts by linking to the same page with new search params. */
export function SortHeaderLink({
  href,
  label,
  state,
  className = '',
  align = 'right',
  children,
}: {
  href: string;
  /** Accessible description of the sort, e.g. "points value". */
  label: string;
  state: SortState;
  className?: string;
  align?: 'left' | 'right';
  children: ReactNode;
}): React.JSX.Element {
  return (
    <th scope="col" aria-sort={state} className={`py-2 font-semibold ${className}`}>
      <Link
        href={href}
        scroll={false}
        className={`inline-flex min-h-8 w-full items-center gap-1 rounded-cut px-2 hover:text-foreground ${focusOutline} ${
          align === 'right' ? 'justify-end' : 'justify-start'
        } ${state === 'none' ? '' : 'text-foreground'}`}
      >
        {children}
        <span className="sr-only">, sort by {label}</span>
        {state === 'none' ? null : (
          <span aria-hidden="true">{state === 'descending' ? '▼' : '▲'}</span>
        )}
      </Link>
    </th>
  );
}

/** How many rows a table shows, a note on reading it, and a link to more. */
export function TableFooter({
  shown,
  total,
  moreHref,
  children,
}: {
  shown: number;
  total: number;
  moreHref: string | null;
  children: ReactNode;
}): React.JSX.Element {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
      <p>
        Showing {shown} of {total} players. {children}
      </p>
      {moreHref ? (
        <Link href={moreHref} scroll={false} className={buttonStyles({ size: 'sm' })}>
          Show 100 more
        </Link>
      ) : null}
    </div>
  );
}
