import Link from 'next/link';
import type React from 'react';

import { resultTone, tableStyles, textLinkStyles } from '@/components/ui/controlStyles';
import { teamSymbolImageStyle, type TeamSymbolFraming } from '@/lib/teamSymbol';
import { cn } from '@/lib/utils';
import { formatCategoryValue } from '@/types/fantasyCategories';

import { teamSymbolOf } from './teamSymbols';

/** Shared score presentation for category head-to-head matchups (manager home, public homepage). */

export type CategoryResult = 'won' | 'lost' | 'drawn' | 'pending';

export interface BoxScoreCategory {
  key: string;
  label: string;
  shortLabel: string;
  result: CategoryResult;
  yourValue: number | null;
  opponentValue: number | null;
}

export interface ScoreTeam {
  teamName: string;
  logoUrl: string | null;
  /** How the symbol is framed, when its owner moved or zoomed it in team settings. */
  logoFraming?: TeamSymbolFraming;
  /** The team's squad page. */
  href?: string;
}

export const resultStyle: Record<
  CategoryResult,
  { letter: string; label: string; className: string }
> = {
  won: { letter: 'W', label: 'won', className: resultTone.win },
  lost: { letter: 'L', label: 'lost', className: resultTone.loss },
  drawn: { letter: 'D', label: 'drawn', className: resultTone.draw },
  pending: { letter: '–', label: 'not started', className: 'bg-muted text-muted-foreground' },
};

const MARK_SIZES = {
  sm: 'size-7 rounded',
  list: 'size-8 rounded-cut',
  md: 'size-10 rounded-cut',
  lg: 'size-12 rounded-cut-float',
  xl: 'size-16 rounded-cut-float md:size-[5.5rem]',
  fill: 'size-full',
} as const;

/**
 * One tile for a team everywhere: the picture its coach uploaded, or a white symbol on a colour,
 * both picked from the team's name (style guide, "Lockups").
 */
export function TeamMark({
  teamName,
  logoUrl,
  logoFraming,
  size = 'md',
  className,
}: ScoreTeam & { size?: keyof typeof MARK_SIZES; className?: string }) {
  const box = cn(
    'flex shrink-0 items-center justify-center overflow-hidden',
    MARK_SIZES[size],
    className
  );
  if (logoUrl) {
    return (
      <span className={cn(box, 'bg-muted')} aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={logoUrl}
          alt=""
          referrerPolicy="no-referrer"
          style={teamSymbolImageStyle(logoFraming)}
          className="h-full w-full object-cover"
        />
      </span>
    );
  }
  const { Icon, colour } = teamSymbolOf(teamName);
  return (
    <span
      className={box}
      style={{ backgroundColor: colour, color: 'white' }}
      data-illustration=""
      aria-hidden="true"
    >
      <Icon className="size-3/5" fill="currentColor" fillOpacity={0.2} />
    </span>
  );
}

export function ResultChip({
  result,
  srLabel,
  className = '',
}: {
  result: CategoryResult;
  srLabel?: string;
  className?: string;
}) {
  const style = resultStyle[result];
  return (
    <span
      className={`flex items-center justify-center rounded-sm text-xs font-bold ${style.className} ${className}`}
    >
      <span aria-hidden="true">{style.letter}</span>
      <span className="sr-only">{srLabel ?? style.label}</span>
    </span>
  );
}

function TeamName({ teamName, href }: ScoreTeam) {
  return href ? (
    <Link href={href} className={cn(textLinkStyles, 'max-md:inline-block max-md:min-h-11')}>
      {teamName}
    </Link>
  ) : (
    teamName
  );
}

/** Two team marks, the category score between them, and one plain-language result line. */
export function MatchupScoreLine({
  you,
  opponent,
  yourWins,
  opponentWins,
  resultLine,
  scored = true,
  stackOnPhones = false,
}: {
  you: ScoreTeam;
  opponent: ScoreTeam;
  yourWins: number;
  opponentWins: number;
  resultLine: string;
  /** False when there is no score to show, so the numbers are left out. */
  scored?: boolean;
  /** Below md, each name sits under its mark, where it has room to wrap instead of being cut. */
  stackOnPhones?: boolean;
}) {
  const nameClamp = stackOnPhones ? 'max-md:max-w-full md:line-clamp-2' : 'line-clamp-2';
  return (
    <div>
      <div
        className={cn(
          'grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-3',
          stackOnPhones && 'max-md:items-start'
        )}
      >
        <div
          className={cn(
            'flex min-w-0 items-center gap-2',
            stackOnPhones && 'max-md:flex-col max-md:items-start'
          )}
        >
          <TeamMark {...you} />
          <span
            className={cn(
              nameClamp,
              'break-words text-sm font-semibold leading-tight text-foreground'
            )}
          >
            <TeamName {...you} />
          </span>
        </div>
        <p
          className={cn(
            'whitespace-nowrap font-display text-3xl font-bold tabular-nums leading-none text-foreground sm:text-4xl',
            stackOnPhones && 'max-md:mt-1'
          )}
          aria-label={
            scored ? `${resultLine}. ${yourWins} categories to ${opponentWins}.` : resultLine
          }
        >
          {scored ? (
            <>
              {yourWins}
              <span className="mx-1.5 text-muted-foreground sm:mx-2">–</span>
              {opponentWins}
            </>
          ) : (
            'v'
          )}
        </p>
        <div
          className={cn(
            'flex min-w-0 items-center justify-end gap-2',
            stackOnPhones && 'max-md:flex-col-reverse max-md:items-end'
          )}
        >
          <span
            className={cn(
              nameClamp,
              'break-words text-right text-sm font-semibold leading-tight text-foreground'
            )}
          >
            <TeamName {...opponent} />
          </span>
          <TeamMark {...opponent} />
        </div>
      </div>
      <p
        className="mt-1 text-center text-xs font-semibold text-muted-foreground"
        aria-hidden="true"
      >
        {resultLine}
      </p>
    </div>
  );
}

/** Category box score: both sides' values, the winning value bold, and a W/L/D row. */
export function CategoryBoxScore({
  caption,
  categories,
  yourLabel = 'You',
  opponentLabel = 'Opp',
  bothForfeited = false,
}: {
  caption: string;
  categories: readonly BoxScoreCategory[];
  /** Neither team could play, so each lost every category: your loss is not the opponent's win. */
  bothForfeited?: boolean;
  yourLabel?: React.ReactNode;
  opponentLabel?: React.ReactNode;
}) {
  // The columns share the width equally. Three characters fit on a phone; averages such as 131.7
  // would run into each other, so a longer number widens the table and a phone scrolls it.
  const longestValue = Math.max(
    ...categories.flatMap((category) =>
      [category.yourValue, category.opponentValue].map(
        (value) => formatCategoryValue(value, category.key).length
      )
    )
  );
  const minWidth =
    longestValue > 3
      ? `max(20rem, calc(3rem + ${categories.length} * (${longestValue}ch + 0.75rem)))`
      : '20rem';
  return (
    <div
      // A phone scrolls this sideways, so the keyboard has to reach it too.
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={0}
      role="group"
      aria-label={caption}
      className="relative overflow-x-auto focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:-outline-offset-2"
    >
      <table
        className={cn(tableStyles.table, 'table-fixed text-xs tabular-nums')}
        style={{ minWidth }}
      >
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className={tableStyles.headRow}>
            <th scope="col" className={cn(tableStyles.th, 'w-12 px-0 py-1.5')}>
              <span className="sr-only">Team</span>
            </th>
            {categories.map((category) => (
              <th
                key={category.key}
                scope="col"
                className={cn(tableStyles.th, tableStyles.number, 'px-1.5 py-2')}
              >
                <abbr title={category.label} className="no-underline">
                  {category.shortLabel}
                </abbr>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {(['you', 'opponent'] as const).map((side) => (
            <tr key={side} className={tableStyles.row}>
              <th
                scope="row"
                className={cn(tableStyles.td, 'px-0 py-1.5 font-semibold text-muted-foreground')}
              >
                {side === 'you' ? yourLabel : opponentLabel}
              </th>
              {categories.map((category) => {
                const value = side === 'you' ? category.yourValue : category.opponentValue;
                const sideWon =
                  (side === 'you' && category.result === 'won') ||
                  (side === 'opponent' && category.result === 'lost' && !bothForfeited);
                const isDrawn = category.result === 'drawn';
                return (
                  <td
                    key={category.key}
                    className={cn(
                      tableStyles.td,
                      tableStyles.number,
                      'px-1.5 py-2',
                      sideWon
                        ? 'bg-tint font-bold text-foreground'
                        : isDrawn
                          ? 'bg-muted font-semibold text-foreground'
                          : 'text-muted-foreground'
                    )}
                  >
                    {formatCategoryValue(value, category.key)}
                    {sideWon ? <span className="sr-only"> (won {category.label})</span> : null}
                  </td>
                );
              })}
            </tr>
          ))}
          <tr className={tableStyles.row}>
            <th
              scope="row"
              className={cn(tableStyles.td, 'px-0 pb-0 pt-2 font-semibold text-muted-foreground')}
            >
              <span className="sr-only">Result</span>
            </th>
            {categories.map((category) => (
              <td key={category.key} className={cn(tableStyles.td, 'pb-0 pl-1 pr-0 pt-2')}>
                <ResultChip
                  result={category.result}
                  srLabel={`${category.label}: ${resultStyle[category.result].label}`}
                  className="ml-auto h-5 w-6"
                />
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
