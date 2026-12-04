import Link from 'next/link';

import type { AflTradeClubChainsModel } from '@/server/aflTradeIntelligence/development/tradeStorySamples';
import { clubSquareBackground } from '@/lib/clubGuernseys';
import type { AflTradeClubChainTrade } from '@/server/aflTradeIntelligence/valuation/clubTradeChains';

import './tradeStory.css';
import { TradePageNotice } from './TradePageNotice';
import {
  clubChainsHref,
  clubStyle,
  formatSigned,
  tradeStoriesHref,
  tradeStoryHref,
  type AflTradePageAudience,
} from './tradePageModel';

const signed = (net: number, provisional: boolean, projected: boolean) =>
  `${formatSigned(net)}${provisional ? '*' : ''}${projected ? ' projected' : ''}`;

/** "2021–2024", or one year when a chain starts and ends in it. */
const yearSpan = (first: number, last: number) =>
  first === last ? `${first}` : `${first}–${last}`;

function TradeRow({
  trade,
  audience,
}: {
  trade: AflTradeClubChainTrade;
  audience?: AflTradePageAudience;
}) {
  return (
    <li>
      <Link
        href={tradeStoryHref(trade.tradeId, audience)}
        className="ts-inset-focus flex min-h-11 items-center justify-between gap-4 px-4 py-2 ts-body hover:bg-muted"
      >
        <span>
          <span className="text-muted-foreground">{trade.year}</span>{' '}
          <span className="font-medium">with {trade.withClubs.join(', ')}</span>
        </span>
        <span className="font-semibold tabular-nums text-foreground">
          {signed(trade.net, trade.provisional, trade.projected)}
        </span>
      </Link>
    </li>
  );
}

/** A small label above a figure or a section: Geist, capitals, muted. */
const eyebrow =
  'font-display ts-small font-semibold uppercase tracking-[0.12em] text-muted-foreground';

function Figure({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="flex flex-col gap-1 px-4 py-3">
      <dt className={eyebrow}>{label}</dt>
      <dd className="m-0 font-display ts-head font-extrabold tabular-nums">{value}</dd>
      {note === undefined ? null : <dd className="m-0 ts-small text-muted-foreground">{note}</dd>}
    </div>
  );
}

function SectionHeading({ id, title, count }: { id: string; title: string; count: number }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b-[1.5px] border-foreground pb-2">
      <h2 id={id} className="font-display ts-head font-bold">
        {title}
      </h2>
      <span className={`${eyebrow} tabular-nums`}>{count}</span>
    </div>
  );
}

/**
 * Every chain of one club (#1051): trades linked by a pick the club received and traded on, each
 * trade's own net and the chain's sum. Private unless the model's source says public. Around the
 * tables: the club's badge and name, three figures for the whole club (trades, chains, net), and,
 * when the public route passes the club list, a row of the other clubs to move on to.
 */
export function ClubChainsPage({
  model,
  clubs = [],
}: {
  model: AflTradeClubChainsModel;
  clubs?: readonly { clubId: string; name: string }[];
}) {
  const { chains } = model;
  const club = chains.clubName;
  const audience = model.source.audience;
  // The public layout already provides the page's <main>.
  const Shell = audience === 'public' ? 'div' : 'main';
  const trades = [...chains.chains.flatMap((chain) => chain.trades), ...chains.standalone];
  const years = trades.map(({ year }) => year);
  const net = trades.reduce((sum, trade) => sum + trade.net, 0);
  const provisional = trades.some((trade) => trade.provisional);
  const projected = trades.some((trade) => trade.projected);
  const otherClubs = clubs.filter(({ clubId }) => clubId !== chains.clubId);
  return (
    <div className="afl-trade-story min-h-screen" data-surface="paper">
      <Shell className="mx-auto w-full max-w-3xl px-4 pt-5 pb-16 sm:px-6">
        <TradePageNotice source={model.source} />
        <nav aria-label="Breadcrumb" className="mb-6 ts-small text-muted-foreground">
          <Link href={tradeStoriesHref(audience)} className="underline underline-offset-2">
            {audience === 'public' ? 'AFL trades' : 'Private trades'}
          </Link>{' '}
          / {club}
        </nav>
        <header data-illustration className="flex items-center gap-4">
          <span
            aria-hidden="true"
            className="size-14 flex-none rounded-full border-2 border-foreground shadow-[0_4px_0_var(--foreground)] sm:size-16"
            style={{ background: clubSquareBackground(club) }}
          />
          <div className="min-w-0">
            <p className={eyebrow}>
              Trade chains
              {years.length === 0 ? null : `, ${yearSpan(Math.min(...years), Math.max(...years))}`}
            </p>
            <h1 className="mt-1 font-display ts-net font-extrabold tracking-tight">{club}</h1>
          </div>
        </header>

        <dl className="mt-6 grid grid-cols-[1fr_1fr_1.8fr] divide-x-[1.5px] divide-foreground border-[1.5px] border-foreground bg-card">
          <Figure label="Trades" value={`${trades.length}`} />
          <Figure label="Chains" value={`${chains.chains.length}`} />
          <Figure
            label={`Net PAV to ${chains.throughSeason}`}
            value={`${formatSigned(net)}${provisional ? '*' : ''}`}
            note={projected ? 'Includes projected' : undefined}
          />
        </dl>

        <p className="mt-5 max-w-prose ts-body text-muted-foreground">
          A chain is trades linked by a pick {club} received and traded on. Its total is the sum of
          its trades&apos; own results for {club}, in PAV to {chains.throughSeason}. Players never
          link trades: each trade values a player at the club that received him. A projected result
          has had no season played since its trade.
        </p>

        <section aria-labelledby="chains-heading" className="mt-10">
          <SectionHeading id="chains-heading" title="Chains" count={chains.chains.length} />
          {chains.chains.length === 0 ? (
            <p className="mt-2 ts-body text-muted-foreground">
              No two of these trades share a pick.
            </p>
          ) : (
            <ol className="mt-4 space-y-4">
              {chains.chains.map((chain) => (
                <li key={chain.trades[0]!.tradeId} className="border border-border bg-card">
                  <div className="flex items-center justify-between gap-4 border-b border-border px-4 py-3">
                    <span className="ts-body font-medium">
                      {chain.trades.length} trades,{' '}
                      {yearSpan(chain.trades[0]!.year, chain.trades.at(-1)!.year)}
                    </span>
                    <b className="ts-head font-semibold tabular-nums text-foreground">
                      {signed(chain.net, chain.provisional, chain.projected)}
                    </b>
                  </div>
                  <ul className="divide-y divide-border">
                    {chain.trades.map((trade) => (
                      <TradeRow audience={audience} key={trade.tradeId} trade={trade} />
                    ))}
                  </ul>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section aria-labelledby="standalone-heading" className="mt-10">
          <SectionHeading
            id="standalone-heading"
            title="Trades on their own"
            count={chains.standalone.length}
          />
          <ul className="mt-4 divide-y divide-border border border-border bg-card">
            {chains.standalone.map((trade) => (
              <TradeRow audience={audience} key={trade.tradeId} trade={trade} />
            ))}
          </ul>
        </section>
        <p className="mt-6 ts-small text-muted-foreground">
          * Provisional: a pick in the trade has no value yet, so the total leaves it out and will
          move.
        </p>

        {otherClubs.length === 0 ? null : (
          <nav
            aria-labelledby="other-clubs"
            data-illustration
            className="mt-14 border-t-[1.5px] border-foreground pt-6"
          >
            <h2 id="other-clubs" className={eyebrow}>
              Another club&apos;s trades
            </h2>
            <ul className="m-0 mt-4 grid list-none grid-cols-6 gap-x-2 gap-y-3 p-0 sm:grid-cols-9">
              {otherClubs.map(({ clubId, name }) => (
                <li key={clubId}>
                  <Link
                    href={clubChainsHref(clubId, name, 'public')}
                    className="group flex min-h-11 flex-col items-center gap-1.5 py-1"
                  >
                    <span
                      aria-hidden="true"
                      className="size-9 rounded-full border-2 border-foreground transition-[translate,box-shadow] duration-150 ease-out group-hover:-translate-y-0.5 group-hover:shadow-[0_3px_0_var(--foreground)] motion-reduce:transition-none"
                      style={{ background: clubSquareBackground(name) }}
                    />
                    <span
                      aria-hidden="true"
                      className="font-display text-xs font-extrabold tracking-wide text-muted-foreground group-hover:text-foreground"
                    >
                      {clubStyle(name).abbreviation}
                    </span>
                    <span className="sr-only">{name}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </Shell>
    </div>
  );
}
