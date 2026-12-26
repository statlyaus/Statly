import Link from 'next/link';

import { ordinal } from '@/components/aflTradeStory/tradePageModel';
import { focusOutline } from '@/components/ui/controlStyles';

import { netText, type ClubTotals } from './clubTradesModel';

const LINK = `font-semibold text-foreground underline underline-offset-4 ${focusOutline}`;

/** The club's sum, its place among the clubs and its record, and what PAV counts. */
export function ClubTradesTotals({
  className,
  totals,
  place,
  ladderHref,
}: {
  className: string;
  totals: ClubTotals;
  /** Null while the club has no result on the trade ladder. */
  place: { position: number; clubs: number } | null;
  /** The ladder the place comes from; null on a private page, which has none to open. */
  ladderHref: string | null;
}) {
  const { years } = totals;
  const placed = place ? `${ordinal(place.position)} of the ${place.clubs} clubs` : null;
  const record = [
    ['Won', totals.won],
    ['Lost', totals.lost],
    ['Level', totals.level],
    ['No result yet', totals.open],
  ] as const;
  return (
    <div className="ground-ink">
      <dl
        className={`${className} grid grid-cols-4 items-end gap-x-4 gap-y-6 py-8 lg:grid-cols-[minmax(0,3.2fr)_repeat(4,minmax(0,1fr))]`}
      >
        {years === null ? null : (
          <div className="col-span-4 flex flex-col-reverse lg:col-span-1">
            <dt className="mt-2 text-muted-foreground">
              Net PAV from trades made {years[0] === years[1] ? 'in ' : ''}
              {years[0] === years[1] ? years[0] : `${years[0]} to ${years[1]}`}
              {placed ? ', ' : null}
              {placed && ladderHref ? (
                <Link href={ladderHref} className={LINK}>
                  {placed}
                </Link>
              ) : (
                placed
              )}
            </dt>
            <dd className="font-display text-7xl leading-[0.85] font-black tracking-[-0.055em] tabular-nums">
              {netText(totals)}
            </dd>
          </div>
        )}
        {record.map(([name, count]) => (
          <div key={name} className="flex h-full flex-col-reverse">
            <dt className="mt-2 text-sm leading-tight text-muted-foreground max-lg:min-h-[2.5em] lg:leading-6 lg:whitespace-nowrap">
              {name}
            </dt>
            <dd className="font-display text-4xl leading-none font-black tracking-tight tabular-nums">
              {count}
            </dd>
          </div>
        ))}
      </dl>
      <p className={`${className} pb-8 text-sm text-muted-foreground`}>
        <span className="block max-w-[80ch]">
          PAV (Player Approximate Value) counts what each player has given the club that drafted or
          traded for them, plus what they are still expected to add.{' '}
          <Link href="/afl/trades/method" className={LINK}>
            How trades are valued
          </Link>
        </span>
        {totals.provisional ? (
          <span className="mt-1 block">
            * A pick has no value yet, so it is left out and the number will move.
          </span>
        ) : null}
      </p>
    </div>
  );
}
