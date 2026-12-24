import Link from 'next/link';

import type {
  GeneralManagerLadder,
  GeneralManagerLadderRow,
} from '@/components/aflGeneralManagers/generalManagerLadder';
import { formatSigned } from '@/components/aflTradeStory/tradePageModel';
import { focusOutline } from '@/components/ui/controlStyles';
import { clubSquareBackground } from '@/lib/clubGuernseys';

/**
 * The front page's general managers board (owner, 2026-11-26): the five heads of football whose
 * clubs' trades came out furthest ahead and the five furthest behind, leading to the full ladder.
 *
 * On a wide screen the two lists face each other across an ink spine, like the two sides of a
 * scoreboard (owner, 2026-12-08): each net sits against the spine and its bar grows away from it,
 * solid cobalt for PAV gained and an empty ink outline for PAV lost, both on one scale. The biggest
 * win and the biggest loss lead their side at a larger size. A pointer over a row lifts it onto a
 * white box with a black outline. On a phone the lists stack and every bar starts at the left.
 */

const SHOWN = 5;

type Side = 'ahead' | 'behind';

const ROW_LAYOUT: Record<Side, string> = {
  ahead: "sm:grid-cols-[minmax(0,15rem)_1fr_auto] sm:[grid-template-areas:'name_bar_net']",
  behind:
    "sm:grid-cols-[auto_1fr_minmax(0,15rem)] sm:[grid-template-areas:'net_bar_name'] sm:text-right",
};

function Column({
  id,
  title,
  side,
  rows,
  scale,
}: {
  id: string;
  title: string;
  side: Side;
  rows: readonly GeneralManagerLadderRow[];
  scale: number;
}) {
  const ahead = side === 'ahead';
  return (
    <div
      className={`flex flex-col gap-2 ${ahead ? 'sm:pr-6' : 'sm:border-l-2 sm:border-foreground sm:pl-6'}`}
    >
      <h3 id={id} className={`font-display text-2xl font-bold ${ahead ? '' : 'sm:text-right'}`}>
        {title}
      </h3>
      <ol aria-labelledby={id} className="isolate tabular-nums">
        {rows.map((row, index) => {
          const lead = index === 0;
          return (
            <li
              key={`${row.person}|${row.club}`}
              className={`relative grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 border-b border-foreground/15 [grid-template-areas:'name_net''bar_bar'] before:absolute before:inset-x-[-0.75rem] before:inset-y-0 before:-z-10 before:bg-white before:opacity-0 before:shadow-[0_0_0_1.5px_var(--foreground)] before:transition-opacity before:duration-150 hover:before:opacity-100 motion-reduce:before:transition-none sm:gap-y-0 ${ROW_LAYOUT[side]} ${lead ? 'py-4' : 'py-2'}`}
            >
              <span className="flex min-w-0 flex-col [grid-area:name]">
                <span className={`truncate font-display font-bold ${lead ? 'text-xl' : ''}`}>
                  {row.person}
                  {row.unconfirmed ? (
                    <>
                      <span aria-hidden="true">*</span>
                      <span className="sr-only"> (dates in the role not confirmed yet)</span>
                    </>
                  ) : null}
                </span>
                <span
                  className={`flex items-center gap-1.5 text-sm text-muted-foreground ${ahead ? '' : 'sm:flex-row-reverse'}`}
                >
                  <span
                    aria-hidden="true"
                    data-club-square=""
                    className="size-[11px] flex-none border border-foreground"
                    style={{ background: clubSquareBackground(row.club) }}
                  />
                  {row.club}, {row.deals} {row.deals === 1 ? 'trade' : 'trades'}
                </span>
              </span>
              <span
                aria-hidden="true"
                className={`flex [grid-area:bar] ${ahead ? 'sm:justify-end' : ''}`}
              >
                <span
                  className={`${lead ? 'h-4' : 'h-2.5'} ${ahead ? 'bg-primary' : 'border-[1.5px] border-foreground'}`}
                  style={{ width: `${Math.max(2, (Math.abs(row.net) / scale) * 100)}%` }}
                />
              </span>
              <b
                className={`font-display font-extrabold [grid-area:net] ${ahead ? 'text-primary' : ''} ${lead ? 'text-4xl leading-none' : 'text-xl'}`}
              >
                {formatSigned(row.net)}
                <span className="sr-only"> PAV</span>
              </b>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function GeneralManagerBoard({
  ladder,
  titleClassName,
}: {
  ladder: GeneralManagerLadder;
  titleClassName: string;
}) {
  const { rows } = ladder;
  if (rows.length < SHOWN * 2) return null;
  const top = rows.slice(0, SHOWN);
  const bottom = rows.slice(-SHOWN).reverse();
  // One scale for both sides, so a bar's length can be compared across the spine.
  const scale = Math.max(...[...top, ...bottom].map(({ net }) => Math.abs(net)));
  return (
    <section aria-labelledby="general-managers">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2 border-b-4 border-foreground pb-3">
        <h2 id="general-managers" className={titleClassName}>
          General managers
        </h2>
        <Link
          href="/afl/trades/general-managers"
          className={`inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4 ${focusOutline}`}
        >
          Every general manager
        </Link>
      </div>
      <p className="mt-3 max-w-3xl text-muted-foreground">
        Each club’s head of football since 2019, by the net PAV of the trades made on their watch.
      </p>
      <div className="mt-5 grid gap-8 sm:grid-cols-2 sm:gap-0">
        <Column
          id="general-managers-top"
          title="Furthest ahead"
          side="ahead"
          rows={top}
          scale={scale}
        />
        <Column
          id="general-managers-bottom"
          title="Furthest behind"
          side="behind"
          rows={bottom}
          scale={scale}
        />
      </div>
      {[...top, ...bottom].some(({ unconfirmed }) => unconfirmed) ? (
        <p className="mt-3 text-sm text-muted-foreground">* Dates in the role not confirmed yet.</p>
      ) : null}
    </section>
  );
}
