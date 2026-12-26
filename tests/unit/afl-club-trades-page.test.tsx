import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { ClubTradesPage } from '@/components/aflClubTrades/ClubTradesPage';
import type { AflTradeClubChainsModel } from '@/server/aflTradeIntelligence/development/tradeStorySamples';
import { buildAflTradeClubChains } from '@/server/aflTradeIntelligence/valuation/clubTradeChains';
import { buildAflTradeClubPage } from '@/server/aflTradeIntelligence/valuation/clubTradePage';

import { clubTradeWorld, clubTradeWorldId } from '../fixtures/aflClubTradeWorld';

const { lines, names } = clubTradeWorld;
const model = (club: string): AflTradeClubChainsModel => ({
  source: { kind: 'sealed_batch', label: 'Made-up trades', audience: 'public' },
  chains: buildAflTradeClubChains(lines, clubTradeWorldId(club), names),
  page: buildAflTradeClubPage(lines, clubTradeWorldId(club), names),
});
const region = (name: RegExp) => within(screen.getByRole('region', { name }));

describe('a club’s trades page', () => {
  it('switches the poster between the best and the worst trade, hiding the other from everyone', async () => {
    const user = userEvent.setup();
    render(<ClubTradesPage model={model('Essendon')} stories={[]} />);
    const shown = () =>
      screen.getAllByRole('heading', { level: 2 }).filter((node) => !node.closest('[inert]'))[0]!
        .textContent;
    const best = shown();
    await user.click(screen.getByRole('button', { name: 'Worst' }));
    expect(screen.getByRole('button', { name: 'Worst' })).toHaveAttribute('aria-pressed', 'true');
    expect(shown()).not.toBe(best);
  });

  it('moves along the chart by arrow key, and shows the trade reached', async () => {
    const user = userEvent.setup();
    render(<ClubTradesPage model={model('Essendon')} stories={[]} />);
    const chart = region(/trades since 2019/u);
    const bars = chart.getAllByRole('button', { name: /^\d{4}, / });
    expect(bars.filter((bar) => bar.tabIndex === 0)).toHaveLength(1);
    bars.find((bar) => bar.tabIndex === 0)!.focus();
    await user.keyboard('{Home}');
    expect(bars[0]).toHaveFocus();
    expect(bars[0]).toHaveAttribute('aria-pressed', 'true');
    expect(chart.getByText(`1 of ${bars.length}`)).toBeInTheDocument();
    await user.keyboard('{ArrowLeft}{ArrowRight}');
    expect(bars[1]).toHaveFocus();
  });

  it('lets a finger scroll past the chart, and picks on a sideways drag', () => {
    render(<ClubTradesPage model={model('Essendon')} stories={[]} />);
    const chart = region(/trades since 2019/u).getByRole('toolbar');
    const bars = within(chart).getAllByRole('button');
    bars.forEach((bar, at) => {
      bar.getBoundingClientRect = () => new DOMRect(at * 10, 0, 10, 100);
    });
    const picked = () => bars.findIndex((bar) => bar.getAttribute('aria-pressed') === 'true');
    const opened = picked();
    const other = opened === 0 ? 1 : 0;
    // The test DOM's pointer events carry no position, so mouse ones stand in, marked as touch.
    const touch = (type: string) =>
      Object.assign(new MouseEvent(type, { bubbles: true, clientX: other * 10 + 5 }), {
        pointerType: 'touch',
      });
    fireEvent(chart, touch('pointerdown'));
    expect(picked()).toBe(opened);
    fireEvent(chart, touch('pointermove'));
    expect(picked()).toBe(other);
  });

  it('keeps a private page off the public site and unshared', () => {
    const essendon = model('Essendon');
    const pair = ['Essendon', 'Carlton'];
    const stories = [
      {
        tradeId: 't',
        year: 2020,
        clubNames: pair,
        clubIds: pair.map(clubTradeWorldId),
        results: pair.map((clubName, at) => ({
          clubId: clubTradeWorldId(clubName),
          clubName,
          net: at === 0 ? 5 : -5,
          provisional: false,
          projected: false,
          received: [],
          receivedValues: [],
          line: [],
        })),
      },
    ];
    const page = (audience: 'public' | undefined) => (
      <ClubTradesPage
        model={{
          ...essendon,
          source: { kind: 'sealed_batch', label: 'Made-up trades', ...(audience && { audience }) },
        }}
        stories={stories}
      />
    );
    const pickCarlton = () =>
      fireEvent.click(region(/Who they trade with/u).getByRole('button', { name: /Carlton/u }));
    const { container, rerender } = render(page('public'));
    const links = () => [...container.querySelectorAll('a')].map((a) => a.getAttribute('href')!);
    expect(links()).toContain('/afl#trade-ladder');
    // From a club it traded with, a reader can go on to that club's own page.
    pickCarlton();
    expect(screen.getByRole('link', { name: 'All Carlton trades' })).toHaveAttribute(
      'href',
      '/afl/trades/clubs/carlton'
    );
    expect(screen.getByRole('button', { name: /share/iu })).toBeInTheDocument();
    rerender(page(undefined));
    expect(screen.getByText(/1st of the 2 clubs/u)).toBeInTheDocument();
    pickCarlton();
    expect(screen.getByRole('link', { name: 'All Carlton trades' })).toHaveAttribute(
      'href',
      `/dev/afl-trade-stories/clubs/${encodeURIComponent(clubTradeWorldId('Carlton'))}`
    );
    expect(screen.queryByRole('button', { name: /share/iu })).toBeNull();
    // The method is public, and says how private values are worked out too.
    expect(links().filter((href) => href.startsWith('/afl'))).toEqual(['/afl/trades/method']);
  });

  it('names the bar under the mouse in place of the highest and lowest', () => {
    render(<ClubTradesPage model={model('Essendon')} stories={[]} />);
    const chart = region(/trades since 2019/u).getByRole('toolbar');
    const bars = within(chart).getAllByRole('button');
    bars.forEach((bar, at) => {
      bar.getBoundingClientRect = () => new DOMRect(at * 10, 0, 10, 100);
    });
    const named = () => bars.flatMap((bar, at) => (bar.textContent ? [at] : []));
    const ends = named();
    const other = bars.findIndex((_, at) => !ends.includes(at));
    const mouse = (type: string) =>
      Object.assign(new MouseEvent(type, { bubbles: true, clientX: other * 10 + 5 }), {
        pointerType: 'mouse',
      });
    fireEvent(chart, mouse('pointermove'));
    expect(named()).toEqual([other]);
    fireEvent.pointerLeave(chart);
    expect(named()).toEqual(ends);
  });

  it('keys only the kinds of bar it draws', async () => {
    const user = userEvent.setup();
    const essendon = model('Essendon');
    render(<ClubTradesPage model={essendon} stories={[]} />);
    const chart = region(/trades since 2019/u);
    const key = () =>
      within(chart.getByRole('list', { name: 'What the bars mean' }))
        .getAllByRole('listitem')
        .map((item) => item.textContent);
    expect(key()).toContain('Projected, no season played yet');
    const played = essendon.page.trades.find(
      ({ year }) => !essendon.page.trades.some((trade) => trade.year === year && trade.projected)
    )!;
    await user.click(chart.getByRole('button', { name: String(played.year) }));
    expect(key()).not.toContain('Projected, no season played yet');
  });

  it('filters the chart to one year', async () => {
    const user = userEvent.setup();
    render(<ClubTradesPage model={model('Essendon')} stories={[]} />);
    const chart = region(/trades since 2019/u);
    await user.click(chart.getByRole('button', { name: '2020' }));
    for (const bar of chart.getAllByRole('button', { name: /^\d{4}, / }))
      expect(bar).toHaveAccessibleName(/^2020, /u);
  });

  it('steps through a chain to where it ended, on the chain’s own net', async () => {
    const user = userEvent.setup();
    const essendon = model('Essendon');
    render(<ClubTradesPage model={essendon} stories={[]} />);
    const chains = region(/Follow a pick/u);
    const next = chains.getByRole('button', { name: 'Next' });
    for (let step = 0; step < essendon.page.chains[0]!.tradeIds.length; step += 1)
      await user.click(next);
    expect(next).toBeDisabled();
    expect(chains.getByText(/Where it ended/u)).toBeInTheDocument();
    expect(chains.getByRole('button', { name: 'Replay' })).toBeInTheDocument();
  });

  it('names each stop of a chain by the words it shows', () => {
    const essendon = model('Essendon');
    render(<ClubTradesPage model={essendon} stories={[]} />);
    const { tradeIds } = essendon.page.chains[0]!;
    const first = essendon.page.trades.find(({ id }) => id === tradeIds[0])!;
    const stop = region(/Follow a pick/u).getByRole('button', {
      name: new RegExp(`^Trade 1 of ${tradeIds.length}, ${first.year} `, 'u'),
    });
    expect(stop).not.toHaveAttribute('aria-label');
    for (const { name } of first.clubs) expect(stop).toHaveAccessibleName(new RegExp(name, 'u'));
  });

  it('lists every trade once with a link to its page', () => {
    const essendon = model('Essendon');
    const { container } = render(<ClubTradesPage model={essendon} stories={[]} />);
    expect(container.querySelectorAll('details li')).toHaveLength(essendon.page.trades.length);
  });

  it('leaves out what a club does not have', () => {
    const full = model('Essendon');
    const projected = full.page.trades.filter((trade) => trade.projected).slice(0, 1);
    render(
      <ClubTradesPage model={{ ...full, page: { trades: projected, chains: [] } }} stories={[]} />
    );
    expect(screen.getByText(/no best or worst one to show/u)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Worst' })).toBeNull();
    expect(screen.queryByRole('region', { name: /Follow a pick/u })).toBeNull();
    expect(screen.queryByRole('region', { name: /Who they trade with/u })).toBeNull();
    expect(screen.getByRole('region', { name: /The one trade since/u })).toBeInTheDocument();
  });
});
