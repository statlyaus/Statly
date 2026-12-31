'use client';

import { startTransition, useEffect, useOptimistic, useState } from 'react';
import { useRouter } from 'next/navigation';

import { tradeSearchText, tradesListHref, type TradesListQuery } from './tradesListQuery';

/** How long typing rests before the address follows; Safari refuses a flood of history changes. */
const SEARCH_SETTLE_MS = 300;
/** How long a menu choice rests, so stepping a select with the keyboard is one page, not one per key. */
const CHOICE_SETTLE_MS = 400;

/** A choice the list already shows and the address does not have yet. */
interface Draft {
  readonly query: TradesListQuery;
  /** The address it was made on: a draft from another address is out of date. */
  readonly from: string;
  /** A menu choice is a new history entry; a search changes the one it is on. */
  readonly history: 'push' | 'replace';
}

/**
 * Whether a click will change this window's address: not a new tab or window, another scheme, or a
 * link within the page or to where the reader already is.
 */
function changesAddress(event: MouseEvent): boolean {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
    return false;
  const link = event.target instanceof Element ? event.target.closest('a') : null;
  if (!link?.href || (link.target !== '' && link.target !== '_self')) return false;
  const to = new URL(link.href);
  const { origin, pathname, search } = window.location;
  return (
    /^https?:$/u.test(to.protocol) &&
    (to.origin !== origin || to.pathname !== pathname || to.search !== search)
  );
}

/**
 * The query the trades list shows, ahead of the one the server last answered (`answered`). A filter
 * link asks for its page at once; a menu choice or a search shows at once and asks once it has rested.
 * The address stays the record: Back, a reload and a shared link show what it says.
 *
 * A new search looks through every year, so it also moves the year filter to "all", and clearing it
 * goes back to the year the reader was on. A year picked during a search narrows it.
 */
export function useTradesListQuery(answered: TradesListQuery) {
  const router = useRouter();
  // The query whose page is on its way, until it lands, and how it was asked for.
  const [asked, setAsked] = useOptimistic<Pick<Draft, 'query' | 'history'>>({
    query: answered,
    history: 'replace',
  });
  const [draft, setDraft] = useState<Draft | null>(null);
  const [typed, setTyped] = useState('');
  const [yearsBefore, setYearsBefore] = useState<Pick<TradesListQuery, 'year' | 'years'> | null>(
    null
  );

  const askedHref = tradesListHref(asked.query);
  const live = draft?.from === askedHref ? draft : null;
  // Another link's page overtook the choice; kept, it would come back with the address it was made on.
  if (draft && !live) setDraft(null);
  const query = (live ?? asked).query;
  const href = tradesListHref(query);
  const search = query.search ?? '';

  function ask(next: TradesListQuery, history: Draft['history'], scroll: boolean) {
    setDraft(null);
    startTransition(() => {
      setAsked({ query: next, history });
      router[history](tradesListHref(next), { scroll });
    });
  }

  useEffect(() => {
    if (!live || href === askedHref) return;
    const timer = window.setTimeout(
      () => ask(live.query, live.history, false),
      live.history === 'push' ? CHOICE_SETTLE_MS : SEARCH_SETTLE_MS
    );
    // A link pressed before the choice rests wins: asking now would cancel it.
    const onClick = (event: MouseEvent) => {
      if (changesAddress(event)) window.clearTimeout(timer);
    };
    document.addEventListener('click', onClick, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('click', onClick, true);
    };
    // Each choice is a new draft; nothing else may restart its wait.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);

  return {
    query,
    /** The list is ahead of the server, so the open trade may not be this list's. */
    waiting: href !== tradesListHref(answered),
    /** The search box's text: what was typed, spaces included, while the query still searches for it. */
    searchText: tradeSearchText(typed) === search ? typed : search,
    follow(next: TradesListQuery) {
      if (tradesListHref(next) === askedHref) setDraft(null);
      else ask(next, 'push', true);
    },
    choose(next: TradesListQuery) {
      setDraft({ query: next, from: askedHref, history: 'push' });
    },
    type(text: string) {
      const words = tradeSearchText(text);
      const everyYear = query.year === null && query.years === undefined;
      let next: TradesListQuery = { ...query, search: words || undefined };
      if (search === '' && words !== '') {
        setYearsBefore({ year: query.year, years: query.years });
        next = { ...next, year: null, years: undefined };
      } else if (words === '' && yearsBefore) {
        if (everyYear) next = { ...next, ...yearsBefore };
        setYearsBefore(null);
      }
      setTyped(text);
      // Asking again drops the page on its way, so a search over a filter's page adds the filter's entry.
      setDraft({ query: next, from: askedHref, history: (live ?? asked).history });
    },
  };
}
