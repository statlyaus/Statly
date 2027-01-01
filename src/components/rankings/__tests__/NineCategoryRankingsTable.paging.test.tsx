import { act, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const rowRenders = vi.hoisted(() => ({ tiers: 0 }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
// Every reported category cell asks for its tier once per render, so this counts row renders.
vi.mock('../statTiers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../statTiers')>();
  return {
    ...actual,
    statTierFor: (z: number) => {
      rowRenders.tiers += 1;
      return actual.statTierFor(z);
    },
  };
});

import NineCategoryRankingsTable, {
  type PlayerCategoryRanking,
} from '../NineCategoryRankingsTable';

const POSITIONS = ['DEF', 'MID', 'FWD'];

/** Ranks 1 to `count`. Goals run the other way, so the last player leads that column. */
const ranked = (count: number): PlayerCategoryRanking[] =>
  Array.from({ length: count }, (_, index) => ({
    playerId: `p${index + 1}`,
    playerName: `Player ${String(index + 1).padStart(3, '0')}`,
    team: index === 119 ? 'Fremantle' : 'Geelong',
    position: POSITIONS[index % POSITIONS.length],
    games: 10,
    overall: count - index,
    rank: index + 1,
    categories: {
      goals: { perGame: index / 10, zScore: index / 10 },
      tackles: { perGame: 1, zScore: 0 },
    },
  }));

const show = (count: number) =>
  render(<NineCategoryRankingsTable players={ranked(count)} categories={['goals', 'tackles']} />);
const names = () => [...document.querySelectorAll('tbody a')].map((link) => link.textContent);
const status = () => screen.getByText(/^Showing /u).textContent;
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const search = (value: string) =>
  fireEvent.change(screen.getByLabelText('Search rankings'), { target: { value } });
// jsdom has no layout, so the tests say when the end of the list is near.
const watching = new Set<(entries: { isIntersecting: boolean }[]) => void>();
class FakeObserver {
  constructor(private readonly report: (entries: { isIntersecting: boolean }[]) => void) {}
  observe() {
    watching.add(this.report);
  }
  disconnect() {
    watching.delete(this.report);
  }
}
const nearEnd = (...reports: boolean[]) =>
  act(() => {
    for (const report of [...watching])
      report((reports.length ? reports : [true]).map((isIntersecting) => ({ isIntersecting })));
  });
beforeEach(() => vi.stubGlobal('IntersectionObserver', FakeObserver));
afterEach(() => vi.unstubAllGlobals());

describe('rankings past the first 50 players', () => {
  it('adds 50 players each time the reader nears the end, then stops', () => {
    show(120);
    expect(names()).toHaveLength(50);
    nearEnd();
    expect(names()).toHaveLength(100);
    nearEnd();
    expect(names()).toHaveLength(120);
    expect(watching.size).toBe(0);
  });

  it('adds nothing while the reader is away from the end', () => {
    show(120);
    nearEnd(false);
    expect(names()).toHaveLength(50);
  });

  it('goes by the latest report when a busy browser sends several at once', () => {
    show(120);
    nearEnd(false, true);
    expect(names()).toHaveLength(100);
  });

  it('tells a screen reader how long the whole list is', () => {
    show(120);
    expect(screen.getByRole('table')).toHaveAttribute('aria-rowcount', '121');
  });

  it('watches for nothing when every player fits', () => {
    show(50);
    expect(names()).toHaveLength(50);
    expect(watching.size).toBe(0);
  });

  it('searches every player and keeps the rank', () => {
    show(120);
    search('fremantle');
    expect(names()).toEqual(['Player 120']);
    expect(status()).toBe('Showing 1 of 120 players. Search: fremantle');
    expect(within(screen.getAllByRole('row')[1]).getAllByRole('cell')[0]).toHaveTextContent('120');
  });

  it('sorts every player, not only those shown', () => {
    show(120);
    fireEvent.click(button('G, Goals'));
    expect(names().slice(0, 2)).toEqual(['Player 120', 'Player 119']);
    expect(names()).toHaveLength(50);
  });

  it('re-ranks every player when a category is punted', () => {
    show(120);
    fireEvent.click(button('T, punt Tackles'));
    // Goals alone puts the last player first.
    const [first] = screen.getAllByRole('row').slice(1);
    expect(within(first).getByRole('link')).toHaveTextContent('Player 120');
    expect(within(first).getByText('up 119')).toBeInTheDocument();
  });

  it('counts every matching player, and loads only those', () => {
    show(180);
    fireEvent.click(screen.getByRole('button', { name: 'Midfielders' }));
    expect(names()).toHaveLength(50);
    expect(status()).toBe('Showing 60 of 180 players. Midfielders');
    nearEnd();
    expect(names()).toHaveLength(60);
  });

  it('starts again at 50 when the search or sort changes', () => {
    show(120);
    nearEnd();
    search('player');
    expect(names()).toHaveLength(50);
    nearEnd();
    fireEvent.click(button('Player'));
    expect(names()).toHaveLength(50);
  });

  it('keeps the players shown when only the display changes', () => {
    show(120);
    nearEnd();
    fireEvent.click(button('Z-scores'));
    expect(names()).toHaveLength(100);
  });

  it('is as long as it was when the reader comes back to the same list', () => {
    const players = ranked(180);
    const table = <NineCategoryRankingsTable players={players} categories={['goals', 'tackles']} />;
    const { unmount } = render(table);
    nearEnd();
    unmount();
    render(table);
    expect(names()).toHaveLength(100);
  });

  it('prints every matching player, then returns to those shown', () => {
    show(180);
    fireEvent.click(screen.getByRole('button', { name: 'Midfielders' }));

    // Outside `act`, as in a browser: the rows must be there when the event returns.
    window.dispatchEvent(new Event('beforeprint'));
    expect(names()).toHaveLength(60);
    expect(status()).toBe('Showing 60 of 180 players. Midfielders');

    act(() => {
      window.dispatchEvent(new Event('afterprint'));
    });
    expect(names()).toHaveLength(50);
  });

  it('does not render a row again when a search leaves it unchanged', () => {
    show(120);
    rowRenders.tiers = 0;
    search('player');
    expect(names()).toHaveLength(50);
    expect(rowRenders.tiers).toBe(0);
  });
});
