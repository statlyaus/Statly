'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';

import { badgeStyles, buttonStyles, focusOutline } from '@/components/ui/controlStyles';
import { JumperImage } from '@/components/ui/PremadeImage';
import { getTeamAbbreviation } from '@/lib/teamLogos';
import { cn } from '@/lib/utils';

type Player = readonly [name: string, club: string, position: string];

/** More columns than this would be too narrow for a player's name. */
const COLUMNS = 8;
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

const jumper = (club: string) => `/brand/jumpers/${club.toLowerCase().replaceAll(' ', '-')}.webp`;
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
      <span className="block text-[0.6875rem] text-muted-foreground">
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

  const draft = (player: Player) => {
    setYourPicks([...yourPicks, player]);
    // The player buttons go away with the last pick, so the result takes their focus.
    if (yourPicks.length + 1 === YOUR_PICKS) statusRef.current?.focus();
  };

  return (
    <div className="mt-6">
      <div className="ground-tint p-4 sm:p-5 lg:flex lg:items-center lg:gap-8">
        <div className="lg:w-64 lg:shrink-0">
          <h3
            ref={statusRef}
            tabIndex={-1}
            aria-live="polite"
            className="heading-card break-words outline-none"
          >
            {next
              ? `${columns[YOURS]}, you’re on the clock`
              : `${columns[YOURS]} took ${yourPicks.map(([name]) => shortName(name)).join(' and ')}`}
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {next
              ? `Pick ${yourPicks.length + 1} of ${YOUR_PICKS}. The other teams go after you.`
              : 'A practice draft runs every round against the computer.'}
          </p>
        </div>
        {next ? (
          <ul className="mt-4 grid flex-1 grid-cols-2 gap-2 lg:mt-0 lg:grid-cols-4">
            {left.slice(0, ON_OFFER).map((player, index) => (
              <li key={index}>
                <button
                  type="button"
                  onClick={() => draft(player)}
                  className={buttonStyles({
                    variant: 'outline',
                    className: 'ground-white h-auto w-full justify-start gap-3 p-2 text-left',
                  })}
                >
                  <JumperImage
                    src={jumper(player[1])}
                    sizes="36px"
                    data-illustration=""
                    className="h-auto w-9 shrink-0"
                  />
                  <span className="min-w-0">
                    <span className="sr-only">Draft </span>
                    <PlayerLines player={player} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="mt-4 flex flex-wrap gap-3 lg:mt-0">
            <Link href="/drafts/practice" className={buttonStyles({ variant: 'primary' })}>
              Try a practice draft
            </Link>
            <button
              type="button"
              onClick={() => setYourPicks([])}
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
        className={cn('-mx-4 mt-4 overflow-x-auto px-2.5 sm:-mx-1.5 sm:px-0', focusOutline)}
      >
        <table className="w-full table-fixed border-separate border-spacing-1.5 text-left">
          <caption className="sr-only">
            Sample draft board: a round of keepers, then two live
          </caption>
          <thead>
            <tr>
              {columns.map((team, column) => (
                <th
                  key={column}
                  scope="col"
                  className="w-32 border-b-2 border-foreground px-1 pb-2 align-bottom font-display text-[0.8125rem] font-bold leading-tight break-words text-foreground lg:w-auto"
                >
                  {team}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROUNDS.map((round) => (
              <tr key={round}>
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
                        'h-44 rounded-cut border p-2 align-top',
                        player && 'border-border bg-card',
                        player && column === YOURS && round > 1 && 'ground-tint border-primary',
                        isNext && 'ground-sun border-foreground',
                        !player && !isNext && 'border-dashed border-input'
                      )}
                    >
                      <div className="flex h-5 items-center justify-between text-[0.6875rem] tabular-nums">
                        {round}.{pick}
                        {round === 1 ? (
                          <span className={badgeStyles({ tone: 'brand', size: 'xs' })}>Keeper</span>
                        ) : null}
                      </div>
                      {player ? (
                        <div
                          key={player[0]}
                          className="animate-in fade-in zoom-in-95 duration-300 motion-reduce:animate-none"
                        >
                          <JumperImage
                            src={jumper(player[1])}
                            sizes="52px"
                            data-illustration=""
                            className="mx-auto mb-1 mt-1 block h-auto w-13"
                          />
                          <PlayerLines player={player} />
                        </div>
                      ) : null}
                      {isNext ? (
                        <p className="mt-12 font-display text-base font-extrabold leading-tight">
                          On the clock
                        </p>
                      ) : null}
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
