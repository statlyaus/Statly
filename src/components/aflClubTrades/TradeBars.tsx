'use client';

import { useRef, type KeyboardEvent, type PointerEvent } from 'react';

import { formatSigned, nameList } from '@/components/aflTradeStory/tradePageModel';
import { focusInset } from '@/components/ui/controlStyles';

import { chartScale, netText, shownPav, type ClubTrade } from './clubTradesModel';

const KEYS: Readonly<Record<string, number>> = {
  ArrowRight: 1,
  ArrowLeft: -1,
  Home: -Infinity,
  End: Infinity,
};

/** How a bar is drawn for each kind of trade. Windows contrast themes drop fills, so those are named. */
const FILL = {
  ahead: 'bg-primary forced-colors:bg-[CanvasText]',
  behind: 'bg-foreground forced-colors:bg-[CanvasText]',
  level: 'bg-muted-foreground forced-colors:bg-[CanvasText]',
  early: 'border border-primary bg-[var(--brand-tint)]',
  projected: 'border-2 border-dashed border-primary bg-card',
} as const;

const KEY = {
  ahead: 'Ahead',
  behind: 'Behind',
  level: 'Level',
  early: 'Too early to call',
  projected: 'Projected, no season played yet',
} as const;

const kindOf = (trade: ClubTrade): keyof typeof FILL => {
  if (trade.projected) return 'projected';
  if (trade.early) return 'early';
  const net = shownPav(trade.net);
  return net > 0 ? 'ahead' : net < 0 ? 'behind' : 'level';
};

const fill = (trade: ClubTrade, picked: boolean) =>
  picked
    ? `border-2 border-foreground bg-warning forced-colors:bg-[Highlight] ${trade.projected ? 'border-dashed' : ''}`
    : `${FILL[kindOf(trade)]} group-hover:opacity-70`;

/** What the bars drawn stand for, naming only the kinds that are there. */
export function BarKey({ trades }: { trades: readonly ClubTrade[] }) {
  const kinds = new Set(trades.map(kindOf));
  return (
    <ul
      aria-label="What the bars mean"
      className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground lg:border-b-4 lg:border-foreground lg:pb-3"
    >
      {(['ahead', 'behind', 'level', 'early', 'projected'] as const)
        .filter((kind) => kinds.has(kind))
        .map((kind) => (
          <li key={kind} className="flex items-center gap-2">
            <span aria-hidden="true" className={`h-4 w-3 flex-none ${FILL[kind]}`} />
            {KEY[kind]}
          </li>
        ))}
    </ul>
  );
}

/**
 * The one chart: a bar for every trade by year, up for a gain and down for a loss. The bars are one
 * tab stop; the arrow keys, a pointer or a finger drawn across them pick the trade shown beside it.
 */
export function TradeBars({
  trades,
  all,
  year,
  picked,
  hovered,
  onPick,
  onHover,
}: {
  /** The bars drawn, in order. */
  trades: readonly ClubTrade[];
  /** Every trade, which sets the scale so a year's bars keep their height. */
  all: readonly ClubTrade[];
  year: number | null;
  picked: ClubTrade;
  /** The bar under the pointer, which is named in place of the highest and lowest. */
  hovered: ClubTrade | null;
  onPick: (trade: ClubTrade) => void;
  onHover: (trade: ClubTrade | null) => void;
}) {
  const plot = useRef<HTMLDivElement>(null);
  const scrubbing = useRef(false);
  const { top, span, lines } = chartScale(all);
  const share = (value: number) => (value / span) * 100;
  const zero = share(top);
  const years = [...new Set(trades.map((trade) => trade.year))];
  const nets = trades.map(({ net }) => net);
  const highest = trades[nets.indexOf(Math.max(...nets))];
  const lowest = trades[nets.indexOf(Math.min(...nets))];

  /** Every bar of a picked year carries its name while there is room for them. */
  const named = year !== null && trades.length <= 9;

  // A year with few of many trades is too narrow for its four digits.
  const roomy = (each: number) =>
    trades.filter((trade) => trade.year === each).length / trades.length > 0.08;

  const nearest = (x: number): ClubTrade => {
    const bars = [...(plot.current?.querySelectorAll<HTMLElement>('[data-bar]') ?? [])];
    const away = bars.map((bar) => {
      const { left, width } = bar.getBoundingClientRect();
      return Math.abs(left + width / 2 - x);
    });
    return trades[away.indexOf(Math.min(...away))] ?? picked;
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const step = KEYS[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const at = Math.min(trades.length - 1, Math.max(0, trades.indexOf(picked) + step));
    onPick(trades[at]!);
    plot.current?.querySelectorAll<HTMLElement>('[data-bar]')[at]?.focus();
  };
  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType === 'mouse') onHover(nearest(event.clientX));
    else if (scrubbing.current) onPick(nearest(event.clientX));
  };
  const stop = () => {
    scrubbing.current = false;
  };

  return (
    <>
      <div
        ref={plot}
        role="toolbar"
        aria-label={`Net PAV of ${trades.length} ${trades.length === 1 ? 'trade' : 'trades'}. Use the arrow keys to move between them.`}
        onKeyDown={onKeyDown}
        onPointerMove={onPointerMove}
        onPointerDown={(event) => {
          // A finger may be here to scroll the page, so only a tap or a sideways drag picks.
          scrubbing.current = event.pointerType !== 'mouse';
        }}
        onPointerUp={stop}
        onPointerCancel={stop}
        onPointerLeave={() => {
          stop();
          onHover(null);
        }}
        className={`relative flex h-[280px] touch-pan-y lg:h-[400px] ${year === null ? 'mt-4 lg:pl-12' : 'my-12'}`}
      >
        {year === null
          ? lines.map((value) => (
              <span
                key={value}
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 border-t border-border"
                style={{ top: `${zero - share(value)}%` }}
              >
                <span className="absolute left-0 hidden -translate-y-full pb-0.5 text-xs text-muted-foreground tabular-nums lg:block">
                  {formatSigned(value, 0)}
                </span>
              </span>
            ))
          : null}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 z-10 h-0.5 -translate-y-1/2 bg-foreground"
          style={{ top: `${zero}%` }}
        />
        {years.map((each, at) => (
          <div
            key={each}
            className={`flex min-w-6 ${at > 0 ? 'ml-1.5 lg:ml-4' : ''}`}
            style={{ flex: trades.filter((trade) => trade.year === each).length }}
          >
            {trades
              .filter((trade) => trade.year === each)
              .map((trade) => {
                const on = trade.id === picked.id;
                const up = trade.net >= 0;
                const height = Math.max(0.6, Math.abs(share(trade.net)));
                const beyond = up
                  ? { bottom: `calc(${100 - zero + height}% + 6px)` }
                  : { top: `calc(${zero + height}% + 6px)` };
                const position = trades.indexOf(trade) / trades.length;
                return (
                  <button
                    key={trade.id}
                    type="button"
                    data-bar=""
                    tabIndex={on ? 0 : -1}
                    aria-pressed={on}
                    onClick={() => onPick(trade)}
                    aria-label={`${trade.year}, ${nameList(trade.clubs.map(({ name }) => name))}, ${trade.label}, ${netText(trade)}${trade.projected ? ' projected' : trade.early ? ', too early to call' : ''}`}
                    className={`group relative h-full max-w-32 min-w-0 flex-1 cursor-pointer ${focusInset}`}
                  >
                    <span
                      aria-hidden="true"
                      className={`absolute inset-x-px motion-safe:transition-[height,top] motion-safe:duration-300 lg:inset-x-[2px] ${fill(trade, on)}`}
                      style={{ top: `${up ? zero - height : zero}%`, height: `${height}%` }}
                    />
                    {(
                      hovered
                        ? trade === hovered && !named
                        : year === null && (trade === highest || trade === lowest)
                    ) ? (
                      <span
                        aria-hidden="true"
                        className={`pointer-events-none absolute z-20 hidden text-xs font-semibold whitespace-nowrap lg:block ${
                          hovered ? 'rounded-cut bg-foreground px-2 py-1 text-background' : ''
                        } ${
                          position < 0.12
                            ? 'left-0'
                            : position > 0.85
                              ? 'right-0'
                              : 'left-1/2 -translate-x-1/2'
                        }`}
                        style={beyond}
                      >
                        {trade.label}{' '}
                        <b className="font-display font-extrabold tabular-nums">{netText(trade)}</b>
                      </span>
                    ) : null}
                    {year === null ? null : (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-0 text-center font-display text-xs leading-tight font-bold sm:text-sm"
                        style={beyond}
                      >
                        {named ? <span className="hidden px-1 sm:block">{trade.label}</span> : null}
                        <span
                          className={`tabular-nums ${trades.length > 7 ? 'max-sm:hidden' : ''}`}
                        >
                          {netText(trade)}
                        </span>
                      </span>
                    )}
                  </button>
                );
              })}
          </div>
        ))}
      </div>
      <div aria-hidden="true" className={`mt-2 flex ${year === null ? 'lg:pl-12' : ''}`}>
        {years.map((each, at) => (
          <div
            key={each}
            className={`min-w-6 border-t-2 border-foreground pt-1.5 font-display text-xs font-extrabold tabular-nums lg:text-base ${at > 0 ? 'ml-1.5 lg:ml-4' : ''}`}
            style={{ flex: trades.filter((trade) => trade.year === each).length }}
          >
            {year === null ? (
              <>
                <span className={roomy(each) ? 'lg:hidden' : ''}>’{String(each).slice(2)}</span>
                {roomy(each) ? <span className="hidden lg:inline">{each}</span> : null}
              </>
            ) : (
              each
            )}
          </div>
        ))}
      </div>
    </>
  );
}
