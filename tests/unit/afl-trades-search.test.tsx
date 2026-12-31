import { act, fireEvent, render, screen, within } from '@testing-library/react';
import {
  Activity,
  createElement,
  use,
  useState,
  type ComponentProps,
  type MouseEvent,
  type ReactNode,
} from 'react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { push, replace } = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, replace }) }));
// Outside Next.js's own build `next/link` is the pages router's link, which does nothing here. Like the
// app router's, this one tells `onNavigate` of a plain press and leaves the others to the browser.
vi.mock('next/link', () => ({
  useLinkStatus: () => ({ pending: false }),
  default: ({
    onNavigate,
    prefetch: _prefetch,
    ...props
  }: ComponentProps<'a'> & {
    prefetch?: boolean;
    onNavigate?: (event: { preventDefault: () => void }) => void;
  }) =>
    createElement('a', {
      ...props,
      onClick: (event: MouseEvent) => {
        if (event.metaKey) return;
        event.preventDefault();
        onNavigate?.({ preventDefault: () => {} });
      },
    }),
}));

import { TradesListPage } from '@/components/aflTradeStory/TradesListPage';
import { buildTradesFilterChoices } from '@/components/aflTradeStory/TradesRail';
import { TradesRowsProvider } from '@/components/aflTradeStory/TradesRows';
import {
  filterTrades,
  matchesTradeSearch,
  parseTradesListQuery,
  tradesListRow,
  type TradesListQuery,
} from '@/components/aflTradeStory/tradesListQuery';
import { isKnownTeam } from '@/lib/teamLogos';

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

/**
 * The trades list holds every trade, so a filter or a search changes it at once. The server is asked for
 * the same address afterwards, for the trade open in the preview.
 */
describe('filtering the list in the browser', () => {
  const every: TradesListQuery = { year: null, club: null, sort: 'newest', trade: null };
  const page = (query: TradesListQuery, children?: ReactNode) => (
    <TradesRowsProvider rows={stories.map(tradesListRow)}>
      <TradesListPage query={query} sourceLabel="Sample values" preview={<p>Open trade</p>} />
      {children}
    </TradesRowsProvider>
  );
  const box = () => screen.getByRole('searchbox', { name: /Search trades/u });
  const type = (value: string) => fireEvent.change(box(), { target: { value } });
  const settle = (ms = 300) => act(() => vi.advanceTimersByTime(ms));
  const heading = () => document.getElementById('results-heading')?.textContent;
  const rail = () => within(screen.getByRole('navigation', { name: 'Filter the trades' }));
  const select = (name: string) => screen.getByLabelText<HTMLSelectElement>(name);
  const choose = (name: string, value: string) =>
    fireEvent.change(select(name), { target: { value } });
  const waiting = () => document.querySelector('[data-filter-pending]') !== null;
  const status = () => [...document.querySelectorAll('p[aria-live]')].at(-1)?.textContent;

  beforeEach(() => {
    vi.useFakeTimers();
    replace.mockClear();
    // A real push keeps its transition open until the page lands, so the asked-for list stays up.
    push.mockReset();
    window.history.replaceState(null, '', '/afl/trades?year=2026');
  });
  afterEach(() => {
    vi.useRealTimers();
    window.history.replaceState(null, '', '/');
  });

  it('shows a choice from the menus at once, and asks for its page once the choice has rested', () => {
    render(page({ ...every, year: 2026 }));
    choose('Year', 'all');
    expect(heading()).toBe('2017 to 2026 · 5 trades');
    expect(waiting()).toBe(true);
    settle(200);
    choose('Club', 'geelong');
    expect(heading()).toBe('Geelong · 2017 to 2026 · 2 trades');
    settle(399);
    expect(push).not.toHaveBeenCalled();
    settle(1);
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith('/afl/trades?year=all&club=geelong', { scroll: false });
  });

  it('asks for a filter link’s page straight away, with the search still typed', () => {
    render(page(every));
    type('cats');
    fireEvent.click(rail().getByRole('link', { name: /^2019/u }));
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith('/afl/trades?year=2019&q=cats', { scroll: true });
    settle();
    expect(replace).not.toHaveBeenCalled();
  });

  it('asks at once when a filter link says what is typed but not yet asked for', () => {
    render(page({ ...every, year: 2026 }));
    type('cats');
    fireEvent.click(rail().getByRole('link', { name: /^All years/u }));
    expect(push).toHaveBeenCalledWith('/afl/trades?year=all&q=cats', { scroll: true });
  });

  it('drops a waiting choice when a filter link goes back to the page already asked for', () => {
    render(page(every));
    choose('Year', '2019');
    fireEvent.click(rail().getByRole('link', { name: /^All years/u }));
    expect(select('Year')).toHaveValue('all');
    settle(400);
    expect(push).not.toHaveBeenCalled();
  });

  it('keeps a choice as its own step back when a search follows before its page lands', async () => {
    let land = (_query: TradesListQuery) => {};
    function Router() {
      const [at, setAt] = useState<TradesListQuery | Promise<TradesListQuery>>(every);
      push.mockImplementation(() =>
        setAt(new Promise<TradesListQuery>((resolve) => (land = resolve)))
      );
      return page(at instanceof Promise ? use(at) : at);
    }
    render(<Router />);
    choose('Year', '2019');
    settle(400);
    type('cats');
    settle(400);
    // The search takes over the choice's navigation, so it has to add the step the choice would have.
    expect(replace).not.toHaveBeenCalled();
    expect(push).toHaveBeenLastCalledWith('/afl/trades?year=all&q=cats', { scroll: false });
    await act(async () => land({ ...every, search: 'cats' }));
    type('cats s');
    settle();
    expect(replace).toHaveBeenLastCalledWith('/afl/trades?year=all&q=cats+s', { scroll: false });
  });

  it('forgets a choice that a pressed link overtook, so going back shows the address', () => {
    const { rerender } = render(page(every));
    choose('Year', '2019');
    fireEvent.click(document.querySelector('section li > a')!);
    rerender(page({ ...every, year: 2019, trade: 'elsewhere' }));
    rerender(page(every));
    expect(select('Year')).toHaveValue('all');
    settle(400);
    expect(push).not.toHaveBeenCalled();
  });

  it('shows every year at once from a club’s empty year', () => {
    render(page({ ...every, year: 2017, club: 'geelong' }));
    expect(heading()).toContain('0 trades');
    fireEvent.click(screen.getByRole('link', { name: 'Show every year' }));
    expect(push).toHaveBeenCalledWith('/afl/trades?year=all&club=geelong', { scroll: true });
  });

  it('leaves a filter link opened in a new tab to the browser', () => {
    render(page(every));
    const link = rail().getByRole('link', { name: /^2019/u });
    link.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(link, { metaKey: true });
    expect(push).not.toHaveBeenCalled();
  });

  it('keeps a newer choice when an earlier page lands before it applies', () => {
    const { rerender } = render(page(every));
    choose('Year', '2019');
    settle(400);
    // The server's answer to the first choice.
    rerender(page({ ...every, year: 2019 }));
    choose('Year', '2020');
    rerender(page({ ...every, year: 2019 }));
    expect(select('Year')).toHaveValue('2020');
    settle(400);
    expect(push).toHaveBeenLastCalledWith('/afl/trades?year=2020', { scroll: false });
  });

  it('shows the address’s filters and search again after going back', () => {
    const { rerender } = render(page({ ...every, year: 2019, club: 'geelong', search: 'cats' }));
    rerender(page(every));
    expect(select('Year')).toHaveValue('all');
    expect(select('Club')).toHaveValue('');
    expect(box()).toHaveValue('');
  });

  it('honours a menu choice made before the page was ready', () => {
    const container = document.body.appendChild(document.createElement('div'));
    container.innerHTML = renderToString(page(every));
    container.querySelector<HTMLSelectElement>('select[name="year"]')!.value = '2019';
    render(page(every), { container, hydrate: true });
    expect(heading()).toBe('2019 · 1 trade');
    settle(400);
    expect(push).toHaveBeenCalledWith('/afl/trades?year=2019', { scroll: false });
  });

  it('still applies a waiting choice after React tears its effects down and sets them up again', () => {
    const shown = (mode: 'visible' | 'hidden') => <Activity mode={mode}>{page(every)}</Activity>;
    const { rerender } = render(shown('visible'));
    choose('Year', '2019');
    rerender(shown('hidden'));
    rerender(shown('visible'));
    settle(400);
    expect(push).toHaveBeenCalledTimes(1);
  });

  it('searches every year at once, and goes back to the year when cleared', () => {
    const { rerender } = render(page({ ...every, year: 2026 }));
    type('cats');
    expect(screen.getByRole('status')).toHaveTextContent('2 trades match');
    expect(select('Year').options[0]!.text).toBe('All years (2)');
    expect(select('Club').options[0]!.text).toBe('All clubs (2)');
    settle();
    expect(replace).toHaveBeenLastCalledWith('/afl/trades?year=all&q=cats', { scroll: false });

    rerender(page({ ...every, search: 'cats' }));
    type('');
    expect(heading()).toBe('2026 · 1 trade');
    settle();
    expect(replace).toHaveBeenLastCalledWith('/afl/trades?year=2026', { scroll: false });
  });

  it('keeps a space typed between two words when the page for the first lands', () => {
    const { rerender } = render(page(every));
    type('jeremy ');
    settle();
    rerender(page({ ...every, search: 'jeremy' }));
    expect(box()).toHaveValue('jeremy ');
  });

  it('keeps a year picked during a search', () => {
    const { rerender } = render(page({ ...every, year: 2026 }));
    type('cats');
    settle();
    rerender(page({ ...every, year: 2019, search: 'cats' }));
    type('cats s');
    settle();
    expect(replace).toHaveBeenLastCalledWith('/afl/trades?year=2019&q=cats+s', { scroll: false });
    type('');
    settle();
    expect(replace).toHaveBeenLastCalledWith('/afl/trades?year=2019', { scroll: false });
  });

  it('does not cancel a link pressed before typing rests', () => {
    render(page(every));
    type('collingwood');
    const row = screen.getByRole('link', { name: /Reilly O'Brien/u });
    row.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(row);
    settle();
    expect(replace).not.toHaveBeenCalled();
  });

  it.each(['#trade-preview', '/afl/trades?year=2026', 'mailto:someone@example.com'])(
    'still follows the search after a press on %s, which leaves the address as it is',
    (href) => {
      render(page({ ...every, year: 2026 }, <a href={href}>Stay here</a>));
      type('cats');
      const stay = screen.getByRole('link', { name: 'Stay here' });
      stay.addEventListener('click', (event) => event.preventDefault());
      fireEvent.click(stay);
      settle();
      expect(replace).toHaveBeenLastCalledWith('/afl/trades?year=all&q=cats', { scroll: false });
    }
  );

  it('settles when what was typed is longer than a search can be', () => {
    render(page({ ...every, search: 'a'.repeat(100) }));
    type('a'.repeat(120));
    settle();
    expect(box()).toHaveValue('a'.repeat(120));
    expect(screen.getByRole('status')).toHaveTextContent('0 trades match');
    expect(replace).not.toHaveBeenCalled();
  });

  it('says the new order when it changes during a search', () => {
    render(page({ ...every, search: 'cats' }));
    expect(status()).toMatch(/^Listed newest first\./u);
    choose('Order', 'biggest');
    expect(status()).toMatch(/^Listed biggest result first\./u);
  });

  it('sends the search with the filters when there are no scripts to do it', () => {
    render(page({ ...every, search: 'cats' }));
    const form = screen.getByRole<HTMLFormElement>('form', { name: 'Filter the trades' });
    expect(new FormData(form).get('q')).toBe('cats');
  });
});
