import { fireEvent, render, screen, within } from '@testing-library/react';

import { vi, type MockInstance } from 'vitest';

import type { Player } from '@/types/players';

const push = vi.hoisted(() => vi.fn());
const searchParamsMock = vi.hoisted(() => ({ current: new URLSearchParams() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => searchParamsMock.current,
}));

import PlayersPageClient from './PlayersPageClient';
import { toPlayersPageRow, type PlayersPageRow } from './playersPageHelpers';

function makePlayer(index: number, overrides: Partial<Player> = {}): PlayersPageRow {
  return toPlayersPageRow({
    id: `player-${index}`,
    name: `Player ${String(index).padStart(2, '0')}`,
    team: index % 2 ? 'Geelong' : 'Carlton',
    position: 'MID',
    games: 2,
    statsSeason: 2025,
    stats: { goals: index, tackles: 10 },
    ...overrides,
  } as Player);
}

function makePlayers(count: number): PlayersPageRow[] {
  return Array.from({ length: count }, (_, index) => makePlayer(index + 1));
}

const phoneMatchMedia = () => ({
  matches: true,
  addEventListener: () => {},
  removeEventListener: () => {},
});

const goalsHeader = () => screen.getByRole('button', { name: 'G, Goals' }).closest('th');

const bodyRows = () => within(screen.getByRole('table')).getAllByRole('row').slice(1);

describe('PlayersPageClient', () => {
  let replaceState: MockInstance<History['replaceState']>;
  beforeEach(() => {
    searchParamsMock.current = new URLSearchParams();
    replaceState = vi.spyOn(window.history, 'replaceState');
  });

  it('lists players in a table of per-game averages for the default categories', () => {
    render(<PlayersPageClient players={[makePlayer(3)]} seasons={[2025]} season={2025} />);

    expect(screen.getByRole('heading', { level: 1, name: 'Players' })).toBeInTheDocument();
    const header = within(screen.getByRole('table')).getAllByRole('columnheader');
    expect(header.map((cell) => cell.querySelector('[aria-hidden="true"]')?.textContent)).toEqual([
      'Player',
      'GP',
      'G',
      'SI',
      'MG',
      'CP',
      'CL',
      'T',
      'ITC',
      'CM',
      'DE%',
    ]);
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toContain('G Goals');

    const [row] = bodyRows();
    expect(within(row).getByRole('link', { name: 'Player 03' })).toHaveAttribute(
      'href',
      '/players/player-3'
    );
    expect(row).toHaveTextContent('Geelong · MID');
    expect(
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent)
    ).toEqual(['2', '1.5', '–', '–', '–', '–', '5', '–', '–', '–']);
  });

  it('reads per-game values as recorded and only divides season totals', () => {
    render(
      <PlayersPageClient
        players={[
          makePlayer(7, {
            games: 4,
            statsSeason: 2025,
            stats: {},
            statsBySeason: {
              '2025': {
                games: 4,
                dataThrough: null,
                stats: { goals: 8, tackles: 5.5 },
                basisByStat: { goals: 'TOTAL', tackles: 'PER_GAME' },
              },
            },
          }),
        ]}
        seasons={[2025]}
        season={2025}
      />
    );

    const [row] = bodyRows();
    const cells = within(row)
      .getAllByRole('cell')
      .map((cell) => cell.textContent);
    expect([cells[0], cells[1], cells[6]]).toEqual(['4', '2', '5.5']);
  });

  it('sorts by a category from its column header, best first', () => {
    render(<PlayersPageClient players={makePlayers(3)} seasons={[2025]} season={2025} />);

    fireEvent.click(screen.getByRole('button', { name: 'G, Goals' }));

    expect(goalsHeader()).toHaveAttribute('aria-sort', 'descending');
    expect(bodyRows()[0]).toHaveTextContent('Player 03');

    fireEvent.click(screen.getByRole('button', { name: 'G, Goals' }));

    expect(goalsHeader()).toHaveAttribute('aria-sort', 'ascending');
    expect(bodyRows()[0]).toHaveTextContent('Player 01');
  });

  it('states how many matching players are shown and reveals the rest on request', () => {
    render(<PlayersPageClient players={makePlayers(60)} seasons={[2025]} season={2025} />);

    expect(bodyRows()).toHaveLength(50);
    expect(screen.getByText('Showing 50 of 60 players')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Show 10 more players' }));

    expect(bodyRows()).toHaveLength(60);
    expect(screen.queryByRole('button', { name: /more player/ })).not.toBeInTheDocument();
  });

  it('starts again from the first page when the search or club changes', () => {
    render(<PlayersPageClient players={makePlayers(120)} seasons={[2025]} season={2025} />);

    fireEvent.click(screen.getByRole('button', { name: 'Show 50 more players' }));
    expect(bodyRows()).toHaveLength(100);

    fireEvent.change(screen.getByLabelText('Filter by club'), { target: { value: 'Geelong' } });
    expect(screen.getByText('Showing 50 of 60 players')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Search players'), { target: { value: 'Player 101' } });
    expect(screen.getByText('Showing 1 of 1 player')).toBeInTheDocument();
  });

  it('explains an empty result', () => {
    render(<PlayersPageClient players={makePlayers(2)} seasons={[2025]} season={2025} />);

    fireEvent.change(screen.getByLabelText('Search players'), { target: { value: 'nobody' } });

    expect(screen.getByText('No players match those filters')).toBeInTheDocument();
    expect(screen.getByText('Showing 0 players')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('picks the stats season, reloading the page for it', () => {
    push.mockReset();
    render(<PlayersPageClient players={[makePlayer(1)]} seasons={[2026, 2025]} season={2026} />);

    const picker = screen.getByRole('combobox', { name: 'Stats season' });
    expect(picker).toHaveValue('2026');
    expect(
      within(picker)
        .getAllByRole('option')
        .map((o) => o.textContent)
    ).toEqual(['2026', '2025']);
    expect(screen.getByText(/, 2026 season\./)).toBeInTheDocument();

    fireEvent.change(picker, { target: { value: '2025' } });
    expect(push).toHaveBeenCalledWith('/players?season=2025');
  });

  it('on a phone lists 25 at a time and says how many filters are set behind the button', () => {
    vi.stubGlobal('matchMedia', phoneMatchMedia);
    render(<PlayersPageClient players={makePlayers(60)} seasons={[2025]} season={2025} />);

    expect(bodyRows()).toHaveLength(25);
    fireEvent.click(screen.getByRole('button', { name: 'Show 25 more players' }));
    expect(bodyRows()).toHaveLength(50);

    const filters = screen.getByRole('button', { name: 'Filters' });
    expect(filters).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(filters);
    expect(filters).toHaveAttribute('aria-expanded', 'true');

    fireEvent.change(screen.getByLabelText('Filter by club'), { target: { value: 'Geelong' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Sort by' }), {
      target: { value: 'goals' },
    });
    expect(screen.getByRole('button', { name: 'Filters (2)' })).toBeInTheDocument();
    expect(bodyRows()).toHaveLength(25);
    expect(bodyRows()[0]).toHaveTextContent('Player 59');

    fireEvent.click(screen.getByRole('button', { name: 'Reverse order' }));
    expect(bodyRows()[0]).toHaveTextContent('Player 01');
    expect(replaceState).toHaveBeenLastCalledWith(
      null,
      '',
      '/players?club=Geelong&sort=goals&dir=asc'
    );
    vi.unstubAllGlobals();
  });

  it('shows no season picker when no season has stats yet', () => {
    render(<PlayersPageClient players={[makePlayer(1)]} seasons={[]} season={null} />);

    expect(screen.queryByRole('combobox', { name: 'Stats season' })).not.toBeInTheDocument();
  });

  it('restores search, club filter and sort state from URL search params and syncs changes', () => {
    searchParamsMock.current = new URLSearchParams('q=Player&club=Geelong&sort=goals&dir=desc');

    render(<PlayersPageClient players={makePlayers(4)} seasons={[2025]} season={2025} />);

    expect(screen.getByLabelText('Search players')).toHaveValue('Player');
    expect(screen.getByLabelText('Filter by club')).toHaveValue('Geelong');
    expect(goalsHeader()).toHaveAttribute('aria-sort', 'descending');
    expect(bodyRows()[0]).toHaveTextContent('Player 03');

    fireEvent.change(screen.getByLabelText('Filter by club'), { target: { value: 'Carlton' } });
    expect(replaceState).toHaveBeenCalledWith(
      null,
      '',
      '/players?q=Player&club=Carlton&sort=goals&dir=desc'
    );
  });

  it('keeps the filters when the season changes after them', () => {
    push.mockReset();
    render(<PlayersPageClient players={makePlayers(4)} seasons={[2026, 2025]} season={2026} />);

    fireEvent.change(screen.getByLabelText('Search players'), { target: { value: 'Play' } });
    fireEvent.change(screen.getByLabelText('Filter by club'), { target: { value: 'Geelong' } });
    expect(push).not.toHaveBeenCalled();

    fireEvent.change(screen.getByRole('combobox', { name: 'Stats season' }), {
      target: { value: '2025' },
    });
    expect(push).toHaveBeenCalledWith('/players?season=2025&q=Play&club=Geelong');
  });

  it('follows a new search from the header, and leaves typing here alone', () => {
    const players = makePlayers(3);
    searchParamsMock.current = new URLSearchParams('q=Player 01');
    const page = (search: string) => (
      <PlayersPageClient players={players} seasons={[2025]} season={2025} search={search} />
    );
    const { rerender } = render(page('Player 01'));
    expect(bodyRows()).toHaveLength(1);

    const box = screen.getByRole('searchbox', { name: 'Search players' });
    fireEvent.change(box, { target: { value: 'Player' } });
    rerender(page('Player 01'));
    expect(box).toHaveValue('Player');
    expect(bodyRows()).toHaveLength(3);

    rerender(page('Player 02'));
    expect(box).toHaveValue('Player 02');
    expect(bodyRows()).toHaveLength(1);
  });
});
