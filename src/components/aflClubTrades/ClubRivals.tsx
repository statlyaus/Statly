'use client';

import Link from 'next/link';
import { useState, type CSSProperties } from 'react';

import { nameList } from '@/components/aflTradeStory/tradePageModel';
import { focusInset, focusOutline } from '@/components/ui/controlStyles';
import { RowChevron } from '@/components/ui/RowChevron';

import { ClubJumper } from './ClubJumper';
import {
  clubRivals,
  netText,
  openingRival,
  possessive,
  shownPav,
  tradeYears,
  type ClubRival,
  type ClubTrade,
} from './clubTradesModel';
import { SectionHead } from './SectionHead';

/** The other clubs hung in a row, from the one it gained most from to the one it lost most to. */
export function ClubRivals({
  club,
  trades,
  strangers,
  hrefs,
}: {
  club: string;
  trades: readonly ClubTrade[];
  /** The clubs it has made no trade with. */
  strangers: readonly string[];
  /** Each club's own page, by its name. */
  hrefs: Readonly<Record<string, string>>;
}) {
  const rivals = clubRivals(trades);
  const [picked, setPicked] = useState(() => openingRival(rivals)?.name);
  const rival = rivals.find(({ name }) => name === picked);
  if (!rival) return null;
  const groups = [
    { title: 'Ahead of', rivals: rivals.filter(({ net }) => shownPav(net) > 0) },
    { title: 'Level with', rivals: rivals.filter(({ net }) => shownPav(net) === 0) },
    { title: 'Behind', rivals: rivals.filter(({ net }) => shownPav(net) < 0) },
  ].filter((group) => group.rivals.length > 0);
  const projected = trades.filter((trade) => trade.projected);
  const waiting = [...new Set(projected.map(({ year }) => year))];
  const since = tradeYears(trades)[0];
  const notes = [
    strangers.length > 0
      ? `${club} have made no trade with ${strangers.length === 1 ? strangers[0] : `${strangers.slice(0, -1).join(', ')} or ${strangers.at(-1)}`} since ${since}.`
      : null,
    trades.some(({ clubs }) => clubs.length > 1)
      ? 'A trade with more than one club counts once for each, by what passed between them.'
      : null,
    waiting.length > 0
      ? `The ${nameList(waiting.map(String))} ${projected.length === 1 ? 'trade joins' : 'trades join'} after a season is played.`
      : null,
  ].filter((note) => note !== null);
  return (
    <section aria-labelledby="rivals">
      <SectionHead id="rivals" title="Who they trade with">
        {possessive(club)} net PAV against each club since {since}. Pick a jumper to see the trades
        behind it.
      </SectionHead>
      <div
        className="mt-6 grid gap-x-8 gap-y-8 lg:grid-cols-[var(--groups)]"
        style={
          {
            '--groups': groups.map((group) => `minmax(6rem, ${group.rivals.length}fr)`).join(' '),
          } as CSSProperties
        }
      >
        {groups.map((group) => (
          <div key={group.title}>
            <h3 className="heading-card">{group.title}</h3>
            <ul className="mt-3 grid grid-cols-4 border-t-4 border-foreground sm:grid-cols-[repeat(auto-fill,minmax(4.25rem,1fr))]">
              {group.rivals.map((each) => (
                <li key={each.name}>
                  <RivalButton
                    rival={each}
                    picked={each.name === rival.name}
                    onPick={() => setPicked(each.name)}
                  />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div
        aria-live="polite"
        className="mt-6 grid gap-x-10 gap-y-3 border-t border-border pt-5 lg:min-h-[calc(var(--rows)*2.8rem+1.25rem)] lg:grid-cols-[16rem_minmax(0,1fr)]"
        // Room for the longest list, so the page holds still between clubs.
        style={
          { '--rows': Math.max(3, ...rivals.map((each) => each.trades.length)) } as CSSProperties
        }
      >
        <div>
          <h3 className="heading-card">{rival.name}</h3>
          <p className="mt-1 font-display text-4xl font-black tracking-[-0.04em] tabular-nums">
            {netText(rival)}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            from {rival.trades.length} {rival.trades.length === 1 ? 'trade' : 'trades'}
          </p>
          {hrefs[rival.name] ? (
            <Link
              href={hrefs[rival.name]!}
              prefetch={false}
              className={`mt-1 inline-flex min-h-11 items-center font-semibold underline underline-offset-4 ${focusOutline}`}
            >
              All {rival.name} trades
            </Link>
          ) : null}
        </div>
        <ul>
          {rival.trades.map((trade) => (
            <li key={trade.id} className="border-b border-border">
              <Link
                href={trade.href}
                prefetch={false}
                className={`grid min-h-11 grid-cols-[3rem_minmax(0,1fr)_auto_auto] items-center gap-3 hover:bg-muted ${focusInset}`}
              >
                <span className="font-display font-extrabold tabular-nums">{trade.year}</span>
                <span className="font-semibold">{trade.label}</span>
                <span className="tabular-nums">{netText(trade)}</span>
                <RowChevron />
              </Link>
            </li>
          ))}
        </ul>
      </div>
      {notes.length > 0 ? (
        <p className="mt-3 max-w-[80ch] text-sm text-muted-foreground">{notes.join(' ')}</p>
      ) : null}
    </section>
  );
}

function RivalButton({
  rival,
  picked,
  onPick,
}: {
  rival: ClubRival;
  picked: boolean;
  onPick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={picked}
      onClick={onPick}
      className={`group flex h-full w-full cursor-pointer flex-col items-center px-1 pt-3 pb-3 text-center ${
        picked ? 'outline-2 -outline-offset-2 outline-foreground outline-solid' : 'hover:bg-muted'
      } ${focusInset}`}
    >
      <ClubJumper
        clubName={rival.name}
        sizes="60px"
        className="w-[3.75rem] motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:translate-y-0.5"
      />
      <span className="mt-3 font-display text-sm font-extrabold tabular-nums">
        {netText(rival)}
      </span>
      <span className="mt-0.5 text-xs leading-tight">{rival.name}</span>
    </button>
  );
}
