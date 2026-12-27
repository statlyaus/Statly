import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const replace = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

import { buildTradesFilterChoices, TradesFilterForm } from '@/components/aflTradeStory/TradesRail';
import { SearchCountedProvider } from '@/components/aflTradeStory/SearchCounted';
import { TradesListPage } from '@/components/aflTradeStory/TradesListPage';
import { TradesSearchableList } from '@/components/aflTradeStory/TradesSearchableList';
import {
  filterTrades,
  matchesTradeSearch,
  parseTradesListQuery,
  tradesListRow,
  type TradesListQuery,
} from '@/components/aflTradeStory/tradesListQuery';
import { isKnownTeam } from '@/lib/teamLogos';
import { aflTradeStorySamples } from '@/server/aflTradeIntelligence/development/tradeStorySamples';

/** The trades list's search looks through every year, by player, club, nickname, year or a mix. */

const trade = (tradeId: string, year: number, clubNames: [string, string], received: string) => ({
  tradeId,
  year,
  clubNames,
  clubIds: clubNames.map((name) => `club:${name}`),
  results: clubNames.map((clubName, at) => ({
    clubId: `club:${clubName}`,
    clubName,
    net: at === 0 ? 5 : -5,
    provisional: false,
    projected: false,
    received: at === 0 ? [received] : ['2020 pick 13'],
    receivedValues: [null],
    line: [],
  })),
});
const cameron = trade('cameron', 2020, ['Geelong', 'GWS'], 'Jeremy Cameron');
const earlier = trade('earlier', 2019, ['Geelong', 'Carlton'], 'Jack Steven');
const latest = trade('latest', 2026, ['Collingwood', 'Sydney'], "Reilly O'Brien");
const west = trade('west', 2018, ['West Coast', 'Fremantle'], 'Someone Else');
const bulldogs = trade('bulldogs', 2017, ['Western Bulldogs', 'Melbourne'], 'Another');
const stories = [latest, cameron, earlier, west, bulldogs];
const found = (search: string) =>
  stories.filter((story) => matchesTradeSearch(story, search)).map(({ tradeId }) => tradeId);

describe('a trade as the list sends it to the browser', () => {
  it('leaves out only the season line and the asset values', () => {
    const { results, ...rest } = cameron;
    expect(tradesListRow(cameron)).toStrictEqual({
      ...rest,
      results: results.map(({ clubId, clubName, net, provisional, projected, received }) => ({
        clubId,
        clubName,
        net,
        provisional,
        projected,
        received,
      })),
    });
    const { results: _results, ...unvalued } = cameron;
    expect(tradesListRow(unvalued)).toStrictEqual(unvalued);
  });
});

describe('what a trade search matches', () => {
  it('matches every word in any order, a year being the year of the trade', () => {
    // The 2019 trade holds a 2020 pick, but it is not a 2020 trade.
    expect(found('2020 Geelong')).toEqual(['cameron']);
    expect(found('geelong 2020')).toEqual(['cameron']);
    expect(found('cameron cats')).toEqual(['cameron']);
    expect(found('pick 13 carlton')).toEqual(['earlier']);
    // An asset's own name is found whatever its trade's year.
    expect(found('2020 pick 13')).toHaveLength(5);
    expect(found('')).toHaveLength(5);
    expect(found('fitzroy')).toEqual([]);
  });

  it('knows each club by its nickname and other names', () => {
    expect(found('Magpies')).toEqual(['latest']);
    expect(found('Swans')).toEqual(['latest']);
    expect(found('Greater Western Sydney')).toEqual(['cameron']);
    expect(found('Cats')).toEqual(['cameron', 'earlier']);
    expect(found('obrien')).toEqual(['latest']);
    expect(found('freo')).toEqual(['west']);
    expect(found('dees')).toEqual(['bulldogs']);
  });

  it('tells the Giants from the Swans, the Eagles and the Bulldogs', () => {
    expect(found('sydney')).toEqual(['latest']);
    expect(found('gws')).toEqual(['cameron']);
    expect(found('giants')).toEqual(['cameron']);
    expect(found('western sydney')).toEqual(['cameron']);
    expect(found('Greater Western Sydney Giants 2020')).toEqual(['cameron']);
    expect(found('west')).toEqual(['west', 'bulldogs']);
    expect(found('western')).toEqual(['bulldogs']);
    // Each step of typing the full name still finds the club.
    for (const typed of ['greater', 'greater western', 'greater western s', 'greater western syd'])
      expect(found(typed), typed).toEqual(['cameron']);
    expect(isKnownTeam('Freo')).toBe(false);
  });

  it('searches for the first 100 characters', () => {
    const long = `${'a'.repeat(100)}bcd`;
    expect(parseTradesListQuery({ q: ` ${long}` }, stories).search).toBe('a'.repeat(100));
  });

  it('lists the trades too early to call after the others when the biggest results come first', () => {
    const early = {
      ...trade('early', 2020, ['Geelong', 'Carlton'], 'Someone'),
      results: cameron.results.map((result) => ({ ...result, net: 90, provisional: true })),
    };
    const order = filterTrades([early, cameron, earlier], {
      year: null,
      club: null,
      sort: 'biggest',
    });
    expect(order.map(({ tradeId }) => tradeId)).toEqual(['cameron', 'earlier', 'early']);
  });

  it('counts only the trades found beside each filter', () => {
    const query = { year: null, club: null, sort: 'newest', trade: null, search: 'cats' } as const;
    const { perYear, perClub } = buildTradesFilterChoices(stories, query);
    expect(perYear.all).toBe(2);
    expect(perYear.byYear.get(2026)).toBeUndefined();
    expect(perClub.bySlug.get('sydney')).toBeUndefined();
  });

  it('covers every year unless the address names one', () => {
    const search = (params: Record<string, string>) =>
      filterTrades(stories, parseTradesListQuery(params, stories)).map(({ tradeId }) => tradeId);
    expect(search({})).toEqual(['latest']);
    expect(search({ q: 'cats' })).toEqual(['cameron', 'earlier']);
    expect(search({ q: 'cats', year: '2019' })).toEqual(['earlier']);
  });
});

describe('typing in the search box', () => {
  const list = (query: TradesListQuery) => (
    <TradesSearchableList
      shown={filterTrades(stories, query)}
      query={query}
      selectedId={null}
      listKey="list"
      clubName={null}
      yearsShown={query.year}
    />
  );
  const type = (value: string) =>
    fireEvent.change(screen.getByRole('searchbox', { name: /Search trades/u }), {
      target: { value },
    });
  const settle = () => act(() => vi.advanceTimersByTime(300));

  beforeEach(() => {
    vi.useFakeTimers();
    replace.mockClear();
    window.history.replaceState(null, '', '/afl/trades?year=2026');
  });
  afterEach(() => {
    vi.useRealTimers();
    window.history.replaceState(null, '', '/');
  });

  it('asks for every year once typing rests, and goes back to the year when cleared', () => {
    const { rerender } = render(list({ year: 2026, club: null, sort: 'newest', trade: null }));
    type('cats');
    // Nothing in 2026 matches, but the other years have not been searched yet.
    expect(screen.queryByText(/No trades match/u)).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('Searching');
    settle();
    expect(replace).toHaveBeenLastCalledWith('/afl/trades?year=all&q=cats', { scroll: false });

    window.history.replaceState(null, '', '/afl/trades?year=all&q=cats');
    rerender(list({ year: null, club: null, sort: 'newest', trade: null, search: 'cats' }));
    expect(screen.getByRole('status')).toHaveTextContent('2 trades match');
    type('');
    settle();
    expect(replace).toHaveBeenLastCalledWith('/afl/trades?year=2026', { scroll: false });
  });

  it('keeps a year picked during a search', () => {
    const { rerender } = render(list({ year: 2026, club: null, sort: 'newest', trade: null }));
    type('cats');
    settle();
    window.history.replaceState(null, '', '/afl/trades?year=2019&q=cats');
    rerender(list({ year: 2019, club: null, sort: 'newest', trade: null, search: 'cats' }));
    type('cats s');
    settle();
    expect(replace).toHaveBeenLastCalledWith('/afl/trades?year=2019&q=cats+s', { scroll: false });
  });

  it('does not cancel a link pressed before typing rests', () => {
    render(list({ year: 2026, club: null, sort: 'newest', trade: null }));
    type('collingwood');
    const row = screen.getByRole('link');
    row.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(row);
    settle();
    expect(replace).not.toHaveBeenCalled();
  });

  it.each(['#trade-preview', '/afl/trades?year=2026', 'mailto:someone@example.com'])(
    'still follows the search after a press on %s, which leaves the address as it is',
    (href) => {
      render(
        <>
          {list({ year: 2026, club: null, sort: 'newest', trade: null })}
          <a href={href}>Stay here</a>
        </>
      );
      type('cats');
      const stay = screen.getByRole('link', { name: 'Stay here' });
      stay.addEventListener('click', (event) => event.preventDefault());
      fireEvent.click(stay);
      settle();
      expect(replace).toHaveBeenLastCalledWith('/afl/trades?year=all&q=cats', { scroll: false });
    }
  );

  it('settles on an answer when what was typed is longer than a search can be', () => {
    const long = 'a'.repeat(120);
    window.history.replaceState(null, '', '/afl/trades?year=all');
    render(list({ year: null, club: null, sort: 'newest', trade: null, search: 'a'.repeat(100) }));
    type(long);
    settle();
    expect(screen.getByRole('status')).toHaveTextContent('0 trades match');
  });

  it('leaves the counts out of the filter options until the server has counted the search', () => {
    window.history.replaceState(null, '', '/afl/trades?year=all');
    const page = (query: TradesListQuery) => (
      <SearchCountedProvider>
        <TradesFilterForm stories={stories} query={query} />
        {list(query)}
      </SearchCountedProvider>
    );
    const every = { year: null, club: null, sort: 'newest', trade: null } as const;
    const { rerender } = render(page(every));
    const options = () =>
      ['Year', 'Club'].map(
        (name) => screen.getByLabelText<HTMLSelectElement>(name).options[0]!.text
      );
    expect(options()).toEqual(['All years (5)', 'All clubs (5)']);
    type('cats');
    expect(options()).toEqual(['All years', 'All clubs']);
    rerender(page({ ...every, search: 'cats' }));
    expect(options()).toEqual(['All years (2)', 'All clubs (2)']);
    type('');
    expect(options()).toEqual(['All years', 'All clubs']);
  });

  it('says the new order when it changes during a search', () => {
    const page = (sort: 'newest' | 'biggest') => (
      <TradesListPage
        list={{ ...aflTradeStorySamples.list(), stories }}
        query={{ year: null, club: null, sort, trade: null, search: 'cats' }}
        preview={null}
      />
    );
    const { container, rerender } = render(page('newest'));
    const line = () => [...container.querySelectorAll('p[aria-live]')].at(-1)?.textContent;
    expect(line()).toBe('Listed newest first.');
    rerender(page('biggest'));
    expect(line()).toBe('Listed biggest result first.');
  });

  it('goes with the filters when their form is sent', () => {
    const { container } = render(
      <TradesFilterForm
        stories={stories}
        query={{ year: null, club: null, sort: 'newest', trade: null, search: 'cats' }}
      />
    );
    expect(new FormData(container.querySelector('form')!).get('q')).toBe('cats');
  });
});
