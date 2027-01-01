import { act, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { describe, expect, it, vi } from 'vitest';

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

import NineCategoryRankingsTable, {
  type PlayerCategoryRanking,
} from '../NineCategoryRankingsTable';

// jsdom does not apply the phone's styles, so these cover what the phone layout is built from: the
// controls it adds, what it hides until asked, and the widths its headings and numbers share.
const player = (
  rank: number,
  playerName: string,
  goals: number,
  extra: Partial<PlayerCategoryRanking> = {}
): PlayerCategoryRanking => ({
  playerId: `p${rank}`,
  playerName,
  team: 'Geelong',
  position: 'MID',
  games: 10,
  overall: 5 - rank,
  rank,
  categories: {
    goals: { perGame: goals, zScore: goals },
    tackles: { perGame: null, zScore: null },
  },
  ...extra,
});

const show = () =>
  render(
    <NineCategoryRankingsTable
      players={[player(1, 'Alpha', 0.2), player(2, 'Beta', 1.4, { games: 1 })]}
      categories={['goals', 'tackles']}
      seasons={[2026, 2025]}
      season={2026}
    />
  );
const filters = () => screen.getByRole('button', { name: /^Filters/u });
const names = () => [...document.querySelectorAll('tbody a')].map((link) => link.textContent);
const cellsOf = (name: string) =>
  within(screen.getByRole('link', { name }).closest('tr')!).getAllByRole('cell');

describe('rankings on a phone', () => {
  it('keeps every choice but the search and position behind Filters', () => {
    show();
    expect(filters()).toHaveAttribute('aria-expanded', 'false');
    const panel = document.getElementById(filters().getAttribute('aria-controls')!)!;
    expect(panel).not.toContainElement(screen.getByLabelText('Search rankings'));
    expect(panel).not.toContainElement(screen.getByRole('group', { name: 'Position' }));
    for (const label of ['Minimum games', 'Window', 'Season', 'Sort by']) {
      expect(panel).toContainElement(screen.getByLabelText(label));
    }
    expect(panel).toContainElement(screen.getByRole('button', { name: 'Dual position only' }));
    expect(panel).toContainElement(screen.getByRole('button', { name: 'G, punt Goals' }));

    expect(panel).toHaveClass('hidden');
    fireEvent.click(filters());
    expect(filters()).toHaveAttribute('aria-expanded', 'true');
    expect(panel).not.toHaveClass('hidden');
  });

  it('counts only the set choices that are out of sight', () => {
    show();
    expect(filters()).toHaveTextContent(/^Filters$/u);
    fireEvent.click(screen.getByRole('button', { name: 'Midfielders' }));
    fireEvent.click(screen.getByRole('button', { name: 'G, punt Goals' }));
    fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'games' } });
    expect(filters()).toHaveTextContent('Filters (1)');
  });

  it('sorts from the list, best first, and reverses', () => {
    show();
    fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'goals' } });
    expect(names()).toEqual(['Beta', 'Alpha']);

    const reverse = screen.getByRole('button', { name: 'Reverse order' });
    expect(reverse).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(reverse);
    expect(reverse).toHaveAttribute('aria-pressed', 'true');
    expect(names()).toEqual(['Alpha', 'Beta']);

    // Choosing another order starts it the right way round.
    fireEvent.change(screen.getByLabelText('Sort by'), { target: { value: 'rank' } });
    expect(reverse).toHaveAttribute('aria-pressed', 'false');
  });

  it('gives each heading the width of the numbers under it, so they line up', () => {
    show();
    const width = (element: Element) =>
      [...element.classList].filter((name) => name.startsWith('max-md:w-'));
    const headings = screen.getAllByRole('columnheader').slice(-2);
    const numbers = cellsOf('Alpha').slice(-2);
    expect(width(headings[0])).toHaveLength(1);
    headings.forEach((heading, index) => {
      expect(width(numbers[index])).toEqual(width(heading));
      expect(heading).not.toHaveClass('max-md:hidden');
    });
  });

  it('puts the games played beside the name, where their column is hidden', () => {
    show();
    const row = (name: string) => screen.getByRole('link', { name }).closest('th');
    expect(row('Alpha')).toHaveTextContent('10 games');
    expect(row('Beta')).toHaveTextContent('1 game');
  });

  it('prints the table, because paper is as narrow as a phone', () => {
    const { container } = show();
    const phoneClasses = () =>
      [...container.querySelectorAll('table, table *')].filter((element) =>
        element.getAttribute('class')?.includes('max-md:')
      );
    expect(phoneClasses().length).toBeGreaterThan(0);
    window.dispatchEvent(new Event('beforeprint'));
    expect(phoneClasses()).toEqual([]);
    act(() => {
      window.dispatchEvent(new Event('afterprint'));
    });
    expect(phoneClasses().length).toBeGreaterThan(0);
  });

  it('explains the numbers from a Key button, not on the page', () => {
    show();
    const button = screen.getByRole('button', { name: 'Key' });
    const key = document.getElementById(button.getAttribute('aria-controls')!)!;
    expect(key).toBeEmptyDOMElement();
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    for (const title of ['Bold and grey numbers', 'How Total Z adds up', 'Stat names']) {
      expect(within(key).getByRole('heading', { name: title })).toBeInTheDocument();
    }
    expect(within(key).getByText('Tackles')).toBeInTheDocument();
  });

  it('adds up the first player on the list, without the stats left out', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: 'Key' }));
    const sum = () =>
      screen.getByRole('heading', { name: 'How Total Z adds up' }).closest('section')!;
    expect(sum()).toHaveTextContent('Alpha');
    expect(sum()).toHaveTextContent('+0.2');

    fireEvent.click(screen.getByRole('button', { name: 'G, punt Goals' }));
    expect(within(sum()).getByText('left out')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Search rankings'), { target: { value: 'beta' } });
    expect(sum()).toHaveTextContent('Beta');
  });

  it('keeps the choice of numbers with the table, not the filters', () => {
    show();
    const choice = screen.getByRole('group', { name: 'Numbers in the table' });
    for (const id of filters().getAttribute('aria-controls')!.split(' ')) {
      expect(document.getElementById(id)).not.toContainElement(choice);
    }
    fireEvent.click(within(choice).getByRole('button', { name: 'Z-scores' }));
    expect(filters()).toHaveTextContent(/^Filters$/u);
  });
});
