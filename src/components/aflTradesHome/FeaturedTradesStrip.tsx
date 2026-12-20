import Link from 'next/link';

import { ClubSquare } from '@/components/aflTradeStory/ClubBadge';
import { clubStyle, formatSigned } from '@/components/aflTradeStory/tradePageModel';
import { tradesListHref } from '@/components/aflTradeStory/tradesListQuery';
import { badgeStyles, focusOutline } from '@/components/ui/controlStyles';

import type { FeaturedTradeCircle } from './featuredTrades';

/**
 * A condensed strip of promoted trades from across the years on the home page: compact circular
 * lockups carrying each deal's two club guernseys, a cobalt PAV trajectory line, the trade year as
 * a tape stamp and a short caption linking straight to that trade's page. Marked
 * `data-illustration` so the circular artwork and club-coloured guernseys sit under the same
 * illustration rules as `ClubLogoRow`, with all text off the club colours.
 */

function sparklinePath(curve: readonly number[]): string {
  const points = curve.length >= 2 ? curve : [0, ...curve];
  const min = Math.min(0, ...points);
  const max = Math.max(1, ...points);
  const span = Math.max(1, max - min);
  return points
    .map((value, index) => {
      const x = 24 + (132 * index) / Math.max(1, points.length - 1);
      const y = 144 - ((value - min) / span) * 40;
      return `${index === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
}

function GuernseyMark({
  clubName,
  transform,
}: {
  readonly clubName: string;
  readonly transform: string;
}) {
  const { fill, trim } = clubStyle(clubName);
  return (
    <g transform={transform}>
      <path
        d="M22,6 C17,6 10,9 6,12 L10,27 C13,34 14,40 13,47 L15,82 C15,86 24,87 36,87 C48,87 57,86 57,82 L59,47 C58,40 59,34 62,27 L66,12 C62,9 55,6 50,6 C47,12 42,16 36,16 C30,16 25,12 22,6 Z"
        fill={fill}
        stroke="var(--foreground)"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
      <path
        d="M14,44 L21,44 L21,85 L15,83 Z M51,44 L58,44 L57,83 L51,85 Z"
        fill={trim}
        opacity="0.92"
      />
      <path
        d="M22,6 C26,14 31,17 36,17 C41,17 46,14 50,6"
        fill="none"
        stroke={trim}
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M22,6 C17,6 10,9 6,12 L10,27 C13,34 14,40 13,47 L15,82 C15,86 24,87 36,87 C48,87 57,86 57,82 L59,47 C58,40 59,34 62,27 L66,12 C62,9 55,6 50,6 C47,12 42,16 36,16 C30,16 25,12 22,6 Z"
        fill="none"
        stroke="var(--foreground)"
        strokeWidth="2.6"
        strokeLinejoin="round"
      />
    </g>
  );
}

export function FeaturedTradesStrip({
  trades,
  titleClassName,
}: {
  readonly trades: readonly FeaturedTradeCircle[];
  readonly titleClassName: string;
}) {
  if (trades.length === 0) return null;

  return (
    <section aria-labelledby="featured-trades" data-illustration>
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2 border-b-4 border-foreground pb-3">
        <h2 id="featured-trades" className={titleClassName}>
          Trades worth a look
        </h2>
        <Link
          href={tradesListHref({ year: null, club: null, sort: 'newest' })}
          className={`inline-flex min-h-11 items-center rounded-cut text-sm font-semibold underline underline-offset-4 ${focusOutline}`}
        >
          See every trade
        </Link>
      </div>

      <ul className="mt-6 grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-4 sm:gap-x-6">
        {trades.map((trade) => {
          const toAbbreviation = clubStyle(trade.toClub).abbreviation;
          return (
            <li key={trade.tradeId}>
              <Link
                href={trade.href}
                prefetch={false}
                className={`group flex h-full flex-col items-center rounded-cut px-1 py-2 text-center ${focusOutline}`}
              >
                <span className="relative block">
                  <span
                    data-trade-circle=""
                    aria-hidden="true"
                    className="block size-28 overflow-hidden rounded-full border-2 border-foreground bg-muted shadow-[0_0_0_var(--foreground),0_0_0_0_transparent] transition-[translate,box-shadow] duration-200 ease-out motion-safe:group-hover:-translate-y-1 group-hover:shadow-[0_4px_0_var(--foreground),0_0_0_6px_color-mix(in_srgb,var(--warning)_55%,transparent)] motion-safe:group-focus-visible:-translate-y-1 group-focus-visible:shadow-[0_4px_0_var(--foreground),0_0_0_6px_color-mix(in_srgb,var(--warning)_55%,transparent)] motion-reduce:transition-none sm:size-32"
                  >
                    <svg aria-hidden="true" viewBox="0 0 180 180" className="block size-full">
                      <path
                        d={sparklinePath(trade.curve)}
                        fill="none"
                        stroke="var(--primary)"
                        strokeWidth="3.2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <GuernseyMark
                        clubName={trade.fromClub}
                        transform="translate(24 38) rotate(-9) scale(1)"
                      />
                      <GuernseyMark
                        clubName={trade.toClub}
                        transform="translate(86 42) rotate(7) scale(1.08)"
                      />
                      <path
                        d="M68,28 Q90,15 112,28"
                        fill="none"
                        stroke="var(--foreground)"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                      />
                      <path
                        d="M106,22 L114,29 L104,31"
                        fill="none"
                        stroke="var(--foreground)"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </span>
                  <span
                    className={`absolute -bottom-2.5 left-1/2 -translate-x-1/2 border border-foreground tabular-nums transition-[translate] duration-200 ease-out motion-safe:group-hover:-translate-y-1 motion-safe:group-focus-visible:-translate-y-1 motion-reduce:transition-none ${badgeStyles({ tone: 'neutral', size: 'sm' })}`}
                  >
                    {trade.year}
                  </span>
                </span>

                <span className="mt-4 font-display text-base leading-tight font-extrabold text-foreground underline-offset-4 group-hover:underline">
                  {trade.label}
                </span>

                <span className="mt-1 inline-flex flex-wrap items-center justify-center gap-1.5 text-xs font-semibold tabular-nums text-muted-foreground">
                  <ClubSquare clubName={trade.toClub} />
                  <span aria-hidden="true">{toAbbreviation}</span>
                  <span className="sr-only">{trade.toClub}</span>
                  <b className="font-display text-sm font-extrabold text-foreground">
                    {formatSigned(trade.net)}
                    <span className="sr-only"> PAV</span>
                  </b>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>

      <p className="mt-6 font-sans text-sm text-muted-foreground">
        Realised first-stint PAV per trade.{' '}
        <Link
          href="/afl/trades/method"
          className={`inline-flex min-h-11 items-center rounded-cut font-semibold text-foreground underline underline-offset-4 ${focusOutline}`}
        >
          How trades are valued
        </Link>
      </p>
    </section>
  );
}
