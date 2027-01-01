'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';

import { SketchJumper } from '@/components/fantasyHome/SketchJumper';
import { buttonStyles, focusOutline } from '@/components/ui/controlStyles';
import { getTeamAbbreviation } from '@/lib/teamLogos';
import { cn } from '@/lib/utils';

type Player = readonly [name: string, club: string, position: string];

/** More columns than this would be too narrow for a player's name. */
export const COLUMNS = 8;
const ROUNDS = [1, 2, 3] as const;
/** The visitor picks second from the left, so the snake comes back to them after two picks. */
const YOURS = 1;
const YOUR_PICKS = 2;
const ON_OFFER = 4;

/** Clubs as listed for 2027, after the October 2026 trade period. */
const KEEPERS: readonly Player[] = [
  ['Nick Daicos', 'Collingwood', 'MID'],
  ['Marcus Bontempelli', 'Western Bulldogs', 'MID'],
  ['Errol Gulden', 'Sydney', 'MID'],
  ['Harry Sheezel', 'North Melbourne', 'MID'],
  ['Jordan Dawson', 'Adelaide', 'MID'],
  ['Caleb Serong', 'Fremantle', 'MID'],
  ['Noah Anderson', 'Gold Coast', 'MID'],
  ['Harley Reid', 'West Coast', 'MID'],
];
/** In the order the other teams take them. Enough to fill two rounds. */
const POOL: readonly Player[] = [
  ['Max Holmes', 'Geelong', 'MID'],
  ['Patrick Cripps', 'Carlton', 'MID'],
  ['Jai Newcombe', 'Hawthorn', 'MID'],
  ['Sam Taylor', 'GWS', 'DEF'],
  ['Hugh McCluggage', 'Brisbane', 'MID'],
  ['Jack Sinclair', 'St Kilda', 'DEF'],
  ['Connor Rozee', 'Port Adelaide', 'MID'],
  ['Tristan Xerri', 'North Melbourne', 'RUC'],
  ['Kysaiah Pickett', 'Melbourne', 'FWD'],
  ['Tim Taranto', 'Richmond', 'MID'],
  ['Aaron Naughton', 'Western Bulldogs', 'FWD'],
  ['Mason Redman', 'Essendon', 'DEF'],
  ['Luke Jackson', 'Fremantle', 'RUC'],
  ['Harris Andrews', 'Brisbane', 'DEF'],
  ['Mitch Georgiades', 'Port Adelaide', 'FWD'],
  ['Nick Larkey', 'North Melbourne', 'FWD'],
];

const shortName = (name: string) => name.replace(/^(.)\S*/, '$1.');
const cellKey = (round: number, column: number) => `${round}-${column}`;

/** Plays the draft forward from the keepers until it is the visitor's pick, or the rounds are full. */
function playDraft(columns: number, yourPicks: readonly Player[]) {
  const picks = new Map<string, Player>(
    KEEPERS.slice(0, columns).map((player, column) => [cellKey(1, column), player])
  );
  const left = POOL.filter((player) => !yourPicks.includes(player));
  const across = Array.from({ length: columns }, (_, column) => column);
  const order = [
    ...across.map((column) => [2, columns - 1 - column] as const),
    ...across.map((column) => [3, column] as const),
  ];
  let yourTurn = 0;
  for (const [round, column] of order) {
    const player = column === YOURS ? yourPicks[yourTurn++] : left.shift();
    if (!player) return { picks, left, next: cellKey(round, column) };
    picks.set(cellKey(round, column), player);
  }
  return { picks, left, next: null };
}

function PlayerLines({ player: [name, club, position] }: { readonly player: Player }) {
  return (
    <>
      <span className="block truncate font-display text-[0.8125rem] font-bold leading-tight text-foreground">
        {shortName(name)}
      </span>
      <span className="block text-xs text-muted-foreground">
        <abbr title={club} className="no-underline">
          {getTeamAbbreviation(club)}
        </abbr>{' '}
        {position}
      </span>
    </>
  );
}

/** A keeper league's draft in the visitor's teams. They make one team's picks; the rest follow. */
export function MoveDraftBoard({ teams }: { readonly teams: readonly string[] }) {
  const [yourPicks, setYourPicks] = useState<readonly Player[]>([]);
  const statusRef = useRef<HTMLHeadingElement>(null);
  const columns = teams.slice(0, COLUMNS);
  const { picks, left, next } = playDraft(columns.length, yourPicks);

  // The player buttons change with every pick, so the line that says what happened takes the focus.
  const choose = (nextPicks: readonly Player[]) => {
    setYourPicks(nextPicks);
    statusRef.current?.focus();
  };

  return (
    <div className="mt-6">
      <div className="ground-tint flex flex-col gap-4 p-4 lg:flex-row lg:items-center lg:justify-between lg:gap-8 lg:px-5">
        <div className="min-w-0">
          <h3
            ref={statusRef}
            tabIndex={-1}
            className="heading-card text-balance break-words outline-none"
          >
            {next
              ? `${columns[YOURS]} to pick`
              : `${columns[YOURS]} took ${yourPicks.map(([name]) => shortName(name)).join(' and ')}`}
          </h3>
          <p className="mt-0.5 text-sm text-muted-foreground" aria-live="polite">
            {next
              ? `Your pick ${yourPicks.length + 1} of ${YOUR_PICKS}`
              : 'The practice draft fills a whole squad.'}
          </p>
        </div>
        {next ? (
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:w-176 lg:shrink-0">
            {left.slice(0, ON_OFFER).map((player) => (
              <li key={player[0]}>
                <button
                  type="button"
                  onClick={() => choose([...yourPicks, player])}
                  className={cn(
                    buttonStyles({ variant: 'outline' }),
                    'ground-white h-auto w-full justify-start gap-3 px-3 py-2 text-left'
                  )}
                >
                  <SketchJumper club={player[1]} className="w-10" />
                  <span className="min-w-0">
                    <span className="sr-only">Draft </span>
                    <PlayerLines player={player} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-wrap gap-3">
            <Link href="/drafts/practice" className={buttonStyles({ variant: 'primary' })}>
              Try a practice draft
            </Link>
            <button
              type="button"
              onClick={() => choose([])}
              className={buttonStyles({ variant: 'outline' })}
            >
              Start again
            </button>
          </div>
        )}
      </div>

      <div
        role="region"
        aria-label="Sample draft board"
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Scrollable table needs a keyboard-scroll target.
        tabIndex={0}
        className={cn('mt-4 overflow-x-auto border border-border', focusOutline)}
      >
        <table className="w-full table-fixed border-separate border-spacing-0 text-left">
          <caption className="sr-only">
            Sample draft board: a round of keepers, then two live
          </caption>
          <thead>
            <tr>
              <td className="sticky left-0 z-10 w-20 border-b-2 border-foreground bg-background" />
              {columns.map((team, column) => (
                <th
                  key={column}
                  scope="col"
                  className="w-30 border-b-2 border-foreground pl-[calc(0.625rem+1px)] pr-2.5 py-2.5 align-bottom font-display text-[0.8125rem] font-bold leading-tight break-words text-foreground lg:w-auto"
                >
                  {team}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROUNDS.map((round) => (
              <tr key={round}>
                <th
                  scope="row"
                  className="sticky left-0 z-10 bg-background px-2.5 py-2.5 align-top text-xs font-semibold text-muted-foreground [tr:not(:last-child)>&]:border-b [tr:not(:last-child)>&]:border-border"
                >
                  {round === 1 ? 'Keepers' : `Round ${round}`}
                </th>
                {columns.map((_, column) => {
                  // Snake order: the even rounds run back the other way.
                  const pick = round % 2 === 0 ? teams.length - column : column + 1;
                  const key = cellKey(round, column);
                  const player = picks.get(key);
                  const isNext = key === next;
                  return (
                    <td
                      key={column}
                      className={cn(
                        'h-28 border-l border-border p-2.5 align-top [tr:not(:last-child)>&]:border-b',
                        player && column === YOURS && round > 1 && 'ground-tint',
                        isNext && 'ground-sun'
                      )}
                    >
                      <div className="flex h-full flex-col justify-between">
                        <div className="flex items-start justify-between gap-1 text-xs text-muted-foreground tabular-nums">
                          {round}.{pick}
                          {player ? (
                            <SketchJumper
                              key={player[0]}
                              club={player[1]}
                              className="w-10 animate-in fade-in duration-300 motion-reduce:animate-none"
                            />
                          ) : null}
                        </div>
                        {player ? (
                          <div>
                            <PlayerLines player={player} />
                          </div>
                        ) : null}
                        {isNext ? (
                          <p className="font-display text-[0.8125rem] font-bold leading-tight">
                            On the clock
                          </p>
                        ) : null}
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
