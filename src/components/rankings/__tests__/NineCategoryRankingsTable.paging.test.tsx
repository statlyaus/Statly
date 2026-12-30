import { act, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { describe, expect, it, vi } from 'vitest';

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
const names = () => screen.queryAllByRole('link').map((link) => link.textContent);
const status = () => screen.getByText(/^Showing /u).textContent;
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const search = (value: string) =>
  fireEvent.change(screen.getByLabelText('Search rankings'), { target: { value } });
describe('rankings past the first 50 players', () => {
  it('shows 50 players, then 50 more, then the rest', () => {
    show(120);
    expect(names()).toHaveLength(50);
    expect(status()).toBe('Showing 50 of 120 players');

    fireEvent.click(button('Show 50 more players'));
    expect(names()).toHaveLength(100);
    expect(status()).toBe('Showing 100 of 120 players');
    expect(screen.queryByRole('button', { name: /^Show all/u })).toBeNull();

    fireEvent.click(button('Show 20 more players'));
    expect(names()).toHaveLength(120);
    expect(status()).toBe('Showing 120 of 120 players');
    expect(screen.queryByRole('button', { name: /^Show \d/u })).toBeNull();
  });

  it('shows every player at once', () => {
    show(120);
    fireEvent.click(button('Show all 120 players'));
    expect(names()).toHaveLength(120);
    expect(status()).toBe('Showing 120 of 120 players');
  });

  it('offers nothing more when every player fits', () => {
    show(50);
    expect(names()).toHaveLength(50);
    expect(screen.queryByRole('button', { name: /^Show /u })).toBeNull();
  });

  it('moves focus to the first player it adds', () => {
    show(120);
    fireEvent.click(button('Show 50 more players'));
    expect(screen.getByRole('link', { name: 'Player 051' })).toHaveFocus();
    fireEvent.click(button('Show 20 more players'));
    expect(screen.getByRole('link', { name: 'Player 101' })).toHaveFocus();
  });

  it('searches every player and keeps the rank', () => {
    show(120);
    search('fremantle');
    expect(names()).toEqual(['Player 120']);
    expect(status()).toBe('Showing 1 of 120 players');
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
    expect(within(first).getByText('+119')).toBeInTheDocument();
  });

  it('counts the matching players when a filter leaves more than 50', () => {
    show(180);
    fireEvent.change(screen.getByLabelText('Filter by position'), { target: { value: 'MID' } });
    expect(names()).toHaveLength(50);
    expect(status()).toBe('Showing 50 of 60 matching players');
    fireEvent.click(button('Show 10 more players'));
    expect(status()).toBe('Showing 60 of 180 players');
  });

  it('starts again at 50 when the search or sort changes', () => {
    show(120);
    fireEvent.click(button('Show all 120 players'));
    search('player');
    expect(names()).toHaveLength(50);
    fireEvent.click(button('Show all 120 players'));
    fireEvent.click(button('Player'));
    expect(names()).toHaveLength(50);
  });

  it('keeps the players shown when only the display changes', () => {
    show(120);
    fireEvent.click(button('Show all 120 players'));
    fireEvent.click(button('Z-score'));
    expect(names()).toHaveLength(120);
  });

  it('prints every matching player, then returns to those shown', () => {
    show(180);
    fireEvent.change(screen.getByLabelText('Filter by position'), { target: { value: 'MID' } });

    // Outside `act`, as in a browser: the rows must be there when the event returns.
    window.dispatchEvent(new Event('beforeprint'));
    expect(names()).toHaveLength(60);
    expect(status()).toBe('Showing 60 of 180 players');
    expect(screen.queryByRole('button', { name: /^Show \d/u })).toBeNull();

    act(() => {
      window.dispatchEvent(new Event('afterprint'));
    });
    expect(names()).toHaveLength(50);
    expect(status()).toBe('Showing 50 of 60 matching players');
  });

  it('does not render a row again when a search leaves it unchanged', () => {
    show(120);
    rowRenders.tiers = 0;
    search('player');
    expect(names()).toHaveLength(50);
    expect(rowRenders.tiers).toBe(0);
  });
});
