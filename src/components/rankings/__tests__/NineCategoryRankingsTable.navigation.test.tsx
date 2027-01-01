import { Suspense, use, useState, type ComponentProps } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { FantasyCategoryKey } from '@/types/fantasyCategories';

const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));

import NineCategoryRankingsTable, {
  type PlayerCategoryRanking,
} from '../NineCategoryRankingsTable';

type TableProps = ComponentProps<typeof NineCategoryRankingsTable>;

const player = (
  playerId: string,
  playerName: string,
  rank: number,
  zScores: Partial<Record<FantasyCategoryKey, number>>,
  extra: Partial<PlayerCategoryRanking> = {}
): PlayerCategoryRanking => ({
  playerId,
  playerName,
  team: 'Geelong',
  position: 'MID',
  games: 10,
  overall: 0,
  rank,
  categories: Object.fromEntries(
    Object.entries(zScores).map(([key, zScore]) => [key, { perGame: 1, zScore }])
  ),
  ...extra,
});

const alpha = player('p1', 'Alpha', 1, { goals: 3, tackles: 0.6, clearances: 0.1 });
const beta = player('p2', 'Beta', 2, { goals: 0.2, tackles: 1.4, clearances: 0.3 });

const base: TableProps = {
  players: [alpha, beta],
  seasons: [2026, 2025],
  season: 2026,
  period: 'season',
  categories: ['goals', 'tackles', 'clearances'],
  leagueOptions: [{ id: 'lg_1', name: 'Punt Club' }],
};

const select = (name: string) => screen.getByRole('combobox', { name });
const choose = (name: string, value: string) =>
  fireEvent.change(select(name), { target: { value } });
const options = (name: string) =>
  within(select(name))
    .getAllByRole('option')
    .map((option) => option.textContent);
const punt = (name: string) => screen.getByRole('button', { name });
const heading = (name: string) => screen.getByRole('button', { name }).closest('th');
const names = () => [...document.querySelectorAll('tbody a')].map((link) => link.textContent);

describe('rankings window labels', () => {
  it('says the recent windows count games, not rounds', () => {
    render(<NineCategoryRankingsTable {...base} />);

    expect(options('Window')).toEqual([
      'Full season',
      'Last 3 games',
      'Last 5 games',
      'Last 10 games',
    ]);
  });

  it.each([
    ['season', ['Any', '3+', '5+', '10+']],
    ['last3', ['Any', '3+']],
    ['last5', ['Any', '3+', '5+']],
    ['last10', ['Any', '3+', '5+', '10+']],
  ] as const)('offers only minimums that fit the %s window', (period, expected) => {
    render(<NineCategoryRankingsTable {...base} period={period} />);

    expect(options('Minimum games')).toEqual(expected);
  });
});

describe('changing the rankings view', () => {
  beforeEach(() => {
    router.push.mockReset();
  });

  it.each([
    ['Window', 'last5', '/rankings?season=2026&period=last5'],
    ['Season', '2025', '/rankings?season=2025'],
    ['League categories', 'lg_1', '/rankings?season=2026&league=lg_1'],
  ])('opens a new %s through the router, without a scroll jump', (name, value, href) => {
    render(<NineCategoryRankingsTable {...base} />);

    choose(name, value);

    expect(router.push).toHaveBeenCalledExactlyOnceWith(href, { scroll: false });
  });

  it('shows the new choice and says it is loading until the new rankings arrive', async () => {
    const arrivals = new Map<string, (props: TableProps) => void>();
    // Like the app router: the push suspends its transition until the server answers.
    function Route() {
      const [route, setRoute] = useState<TableProps | Promise<TableProps>>(base);
      router.push.mockImplementation((href: string) =>
        setRoute(new Promise<TableProps>((resolve) => arrivals.set(href, resolve)))
      );
      return <NineCategoryRankingsTable {...(route instanceof Promise ? use(route) : route)} />;
    }
    render(
      <Suspense fallback="Fallback">
        <Route />
      </Suspense>
    );
    fireEvent.click(punt('G, punt Goals'));
    expect(screen.getByRole('table')).toHaveAttribute('aria-busy', 'false');

    await act(async () => choose('Window', 'last5'));
    expect(select('Window')).toHaveValue('last5');
    expect(screen.getByRole('table')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByText('Loading rankings…')).toHaveAttribute('aria-live', 'polite');

    // A second change before the first lands keeps the first.
    await act(async () => choose('Season', '2025'));
    const href = '/rankings?season=2025&period=last5';
    expect(router.push).toHaveBeenLastCalledWith(href, { scroll: false });
    expect(select('Window')).toHaveValue('last5');
    expect(select('Season')).toHaveValue('2025');

    await act(async () => arrivals.get(href)?.({ ...base, season: 2025, period: 'last5' }));
    expect(select('Window')).toHaveValue('last5');
    expect(select('Season')).toHaveValue('2025');
    expect(screen.getByRole('table')).toHaveAttribute('aria-busy', 'false');
    expect(screen.getByText(/^Showing 2 of 2 players/)).toBeInTheDocument();
    expect(punt('G, punt Goals')).toHaveAttribute('aria-pressed', 'true');
  });

  it('keeps the punts, search, filters, display and sort when new rankings arrive', () => {
    const dual = { position: 'DEF/MID' };
    const players = [
      { ...alpha, ...dual },
      { ...beta, ...dual },
    ];
    const { rerender } = render(<NineCategoryRankingsTable {...base} players={players} />);
    fireEvent.click(punt('G, punt Goals'));
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'geel' } });
    fireEvent.click(screen.getByRole('button', { name: 'Midfielders' }));
    choose('Minimum games', '3');
    fireEvent.click(screen.getByRole('button', { name: 'Dual position only' }));
    fireEvent.click(screen.getByRole('button', { name: 'Z-scores' }));
    fireEvent.click(screen.getByRole('button', { name: 'T, Tackles' }));

    rerender(<NineCategoryRankingsTable {...base} players={players} period="last5" />);

    expect(punt('G, punt Goals')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('searchbox')).toHaveValue('geel');
    expect(screen.getByRole('button', { name: 'Midfielders' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(select('Minimum games')).toHaveValue('3');
    expect(screen.getByRole('button', { name: 'Dual position only' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByRole('button', { name: 'Z-scores' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(heading('T, Tackles')).toHaveAttribute('aria-sort', 'descending');
    expect(names()).toEqual(['Beta', 'Alpha']);
  });

  it('lowers a minimum games choice that no longer fits, and restores it with the longer window', () => {
    const { rerender } = render(<NineCategoryRankingsTable {...base} />);
    choose('Minimum games', '10');

    const recent = [
      { ...alpha, games: 5 },
      { ...beta, games: 4 },
    ];
    rerender(<NineCategoryRankingsTable {...base} players={recent} period="last5" />);
    expect(select('Minimum games')).toHaveValue('5');
    expect(names()).toEqual(['Alpha']);

    rerender(<NineCategoryRankingsTable {...base} />);
    expect(select('Minimum games')).toHaveValue('10');
  });

  it('sorts by rank, best first, when the league does not use the sorted category', () => {
    const { rerender } = render(<NineCategoryRankingsTable {...base} />);
    fireEvent.click(screen.getByRole('button', { name: 'CL, Clearances' }));
    expect(names()).toEqual(['Beta', 'Alpha']);

    rerender(<NineCategoryRankingsTable {...base} categories={['goals', 'tackles']} />);

    expect(heading('Rank')).toHaveAttribute('aria-sort', 'ascending');
    expect(names()).toEqual(['Alpha', 'Beta']);

    fireEvent.click(screen.getByRole('button', { name: 'Rank' }));
    expect(heading('Rank')).toHaveAttribute('aria-sort', 'descending');
  });

  it('drops only the punts the new league does not use', () => {
    const { rerender } = render(<NineCategoryRankingsTable {...base} />);
    fireEvent.click(punt('G, punt Goals'));
    fireEvent.click(punt('CL, punt Clearances'));

    rerender(<NineCategoryRankingsTable {...base} categories={['goals', 'tackles']} />);

    expect(punt('G, punt Goals')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/1 of 2 categories active/)).toBeInTheDocument();
  });

  it('treats a league whose every category was punted as having no punts', () => {
    const { rerender } = render(<NineCategoryRankingsTable {...base} />);
    fireEvent.click(punt('G, punt Goals'));
    fireEvent.click(punt('T, punt Tackles'));

    rerender(<NineCategoryRankingsTable {...base} categories={['goals', 'tackles']} />);

    expect(punt('G, punt Goals')).toHaveAttribute('aria-pressed', 'false');
    expect(punt('T, punt Tackles')).toHaveAttribute('aria-pressed', 'false');
    expect(punt('G, punt Goals')).toBeEnabled();
    expect(names()).toEqual(['Alpha', 'Beta']);
    expect(screen.queryByText(/categories active/)).not.toBeInTheDocument();

    fireEvent.click(punt('G, punt Goals'));
    expect(punt('G, punt Goals')).toHaveAttribute('aria-pressed', 'true');
    expect(punt('T, punt Tackles')).toHaveAttribute('aria-pressed', 'false');
  });
});
