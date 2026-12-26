'use client';

import Link from 'next/link';
import { useState } from 'react';

import { nameList } from '@/components/aflTradeStory/tradePageModel';
import { buttonStyles, chipStyles, focusOutline } from '@/components/ui/controlStyles';

import { ClubJumper } from './ClubJumper';
import {
  byYear,
  netText,
  openingTrade,
  quietYears,
  tradeYears,
  type ClubTrade,
} from './clubTradesModel';
import { AssetList } from './MovedAssets';
import { SectionHead } from './SectionHead';
import { TradeBars } from './TradeBars';

/** Every trade of the club on one chart, and the one picked beside it. */
export function TradeExplorer({
  club,
  trades,
  heads,
}: {
  club: string;
  trades: readonly ClubTrade[];
  /** Who ran the club's football department in each trade year. */
  heads: Readonly<Record<number, string>>;
}) {
  const ordered = byYear(trades);
  const [year, setYear] = useState<number | null>(null);
  const [picked, setPicked] = useState(() => openingTrade(trades)?.id);
  const [hovered, setHovered] = useState<ClubTrade | null>(null);
  const years = tradeYears(trades);
  const shown = year === null ? ordered : ordered.filter((trade) => trade.year === year);
  const current = shown.find(({ id }) => id === picked) ?? shown[0];
  if (!current) return null;
  const at = shown.indexOf(current);
  const read = hovered ?? current;
  const pick = (trade: ClubTrade | undefined) => {
    setHovered(null);
    if (trade) setPicked(trade.id);
  };
  const filter = (next: number | null) => {
    setYear(next);
    if (next !== null) pick(ordered.find((trade) => trade.year === next));
  };
  const quiet = quietYears(years);
  const notes = [
    trades.some(({ early, projected }) => early && !projected)
      ? 'Pale bars are too early to call.'
      : null,
    trades.some(({ projected }) => projected)
      ? 'Dashed bars are projected, because no season has been played since those trades.'
      : null,
    quiet.length > 0 ? `There were no trades in ${nameList(quiet.map(String))}.` : null,
  ].filter((note) => note !== null);
  return (
    <section aria-labelledby="every-trade">
      <SectionHead
        id="every-trade"
        title={
          trades.length === 1
            ? `The one trade since ${years[0]}`
            : `All ${trades.length} trades since ${years[0]}`
        }
      >
        {club} are ahead in the blue trades and behind in the black ones. Pick any bar to see who
        moved.
      </SectionHead>
      <div
        role="group"
        aria-label="Year"
        className="mt-5 grid grid-cols-4 gap-2 sm:flex sm:flex-wrap"
      >
        {[null, ...years].map((each) => (
          <button
            key={each ?? 'all'}
            type="button"
            aria-pressed={year === each}
            onClick={() => filter(each)}
            className={`${chipStyles({ picked: year === each, tone: 'ink' })} justify-center tabular-nums`}
          >
            {each ?? 'All'}
          </button>
        ))}
      </div>
      <div className="mt-6 grid gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0">
          <p className="flex items-baseline justify-between gap-4 border-b-4 border-foreground pb-2 font-display">
            <span className="min-w-0 text-lg leading-tight font-bold">{read.label}</span>
            <span className="text-2xl font-black tracking-tight tabular-nums">{netText(read)}</span>
          </p>
          <TradeBars
            trades={shown}
            all={trades}
            year={year}
            picked={current}
            onPick={pick}
            onHover={setHovered}
          />
          {notes.length > 0 ? (
            <p className="mt-3 text-sm text-muted-foreground">{notes.join(' ')}</p>
          ) : null}
          <div className="mt-3 flex items-center gap-3">
            <button
              type="button"
              onClick={() => pick(shown[at - 1])}
              disabled={at === 0}
              className={buttonStyles()}
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() => pick(shown[at + 1])}
              disabled={at === shown.length - 1}
              className={buttonStyles()}
            >
              Next
            </button>
            <span className="text-sm text-muted-foreground tabular-nums">
              {at + 1} of {shown.length}
            </span>
          </div>
        </div>
        <TradeDetail club={club} trade={current} head={heads[current.year]} />
      </div>
    </section>
  );
}

function TradeDetail({
  club,
  trade,
  head,
}: {
  club: string;
  trade: ClubTrade;
  head: string | undefined;
}) {
  const names = trade.clubs.map(({ name }) => name);
  return (
    <article
      aria-live="polite"
      className="flex flex-col border border-border bg-card p-5 lg:min-h-[35rem]"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="heading-card">
            {trade.year} with {nameList(names)}
          </h3>
          <p className="mt-2 font-display text-5xl leading-none font-black tracking-[-0.05em] tabular-nums">
            {netText(trade)}
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            {trade.projected ? 'Projected net PAV' : 'Net PAV'}
            {trade.early && !trade.projected ? ' so far, too early to call' : ` to ${club}`}
          </p>
        </div>
        <div className="flex flex-none">
          {names.slice(0, 3).map((name, at) => (
            <ClubJumper
              key={name}
              clubName={name}
              sizes="96px"
              className={`${names.length > 1 ? 'w-14' : 'w-24'} ${at > 0 ? '-ml-4' : ''}`}
            />
          ))}
        </div>
      </div>
      <div className="mt-5 grid gap-5">
        <AssetList title={`${club} got`} assets={trade.got} most={3} />
        <AssetList title={`${club} gave`} assets={trade.gave} most={3} />
      </div>
      <div className="mt-auto pt-5">
        <p className="text-sm text-muted-foreground">
          {head ? `Head of football: ${head}` : 'Nobody held the head of football role'}
        </p>
        <Link
          href={trade.href}
          prefetch={false}
          className={`inline-flex min-h-11 items-center font-semibold underline underline-offset-4 ${focusOutline}`}
        >
          Open the trade
        </Link>
      </div>
    </article>
  );
}
