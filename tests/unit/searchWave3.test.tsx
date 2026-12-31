import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  pathname: '/leagues/league-1',
  user: { uid: 'user-1', email: 'coach@statly.com.au', displayName: 'Coach' },
  fetchApi: vi.fn(),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push }),
  usePathname: () => mocks.pathname,
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({ id: 'draft-1' }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: mocks.user }),
}));

vi.mock('@/lib/api', () => ({
  fetchApi: (...args: unknown[]) => mocks.fetchApi(...args),
}));

import DraftHistoryDetailPage from '@/app/(app)/drafts/history/[id]/page';
import { TradesListPage } from '@/components/aflTradeStory/TradesListPage';
import { TradesRowsProvider } from '@/components/aflTradeStory/TradesRows';
import LeagueSwitcher from '@/components/navigation/LeagueSwitcher';
import PlayerSearch from '@/components/players/PlayerSearch';
import { SearchField } from '@/components/ui/SearchField';
import WaiverFAABSystem from '@/components/waivers/WaiverFAABSystem';

describe('Wave 3 search fields, searching, and comboboxes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal('fetch', vi.fn());
  });

  it('SearchField renders type=search, enterKeyHint=search, and a decorative Search icon', () => {
    const { container } = render(<SearchField aria-label="Filter items" placeholder="Search" />);

    const input = screen.getByRole('searchbox', { name: 'Filter items' });
    expect(input).toHaveAttribute('type', 'search');
    expect(input).toHaveAttribute('enterKeyHint', 'search');
    expect(input.className).toContain('rounded-cut');
    expect(input.className).toContain('border-input');
    expect(input.className).toContain('pl-9');

    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg?.getAttribute('class')).toContain('pointer-events-none');
  });

  it('PlayerSearch keeps aria-expanded/aria-controls accurate, clears on button or second Escape', async () => {
    const user = userEvent.setup();
    mocks.fetchApi.mockResolvedValue({
      players: [{ id: 'p1', name: 'Nick Daicos', team: 'Collingwood', position: 'MID' }],
    });

    const { container } = render(<PlayerSearch />);
    const input = screen.getByRole('combobox', { name: 'Search players' });

    // Decorative search icon does not trap clicks.
    const icon = container.querySelector('svg');
    expect(icon).toHaveAttribute('aria-hidden', 'true');
    expect(icon?.getAttribute('class')).toContain('pointer-events-none');

    // Focusing empty field does not claim an expanded listbox or dangle aria-controls.
    await user.click(input);
    expect(input).toHaveAttribute('aria-expanded', 'false');
    expect(input).not.toHaveAttribute('aria-controls');
    expect(input).toHaveClass('h-11');
    expect(input.className).toContain('rounded-cut');
    expect(input.className).toContain('border-input');

    // Typing opens the listbox and reveals the Clear button.
    await user.type(input, 'Daicos');
    await waitFor(() => expect(input).toHaveAttribute('aria-expanded', 'true'), { timeout: 1500 });
    expect(input).toHaveAttribute('aria-controls');
    expect(screen.getByRole('button', { name: 'Clear search' })).toBeInTheDocument();

    // First Escape closes the listbox while keeping the text.
    await user.keyboard('{Escape}');
    expect(input).toHaveAttribute('aria-expanded', 'false');
    expect(input).toHaveValue('Daicos');

    // Second Escape clears the search text.
    await user.keyboard('{Escape}');
    expect(input).toHaveValue('');

    // Clear button also clears the text.
    await user.type(input, 'Bont');
    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(input).toHaveValue('');
  });

  it('LeagueSwitcher searches leagues, clears query on Escape before closing, and picks top match on Enter', async () => {
    const user = userEvent.setup();
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          leagues: [
            { id: 'l-1', name: 'Alpha League' },
            { id: 'l-2', name: 'Bravo Cup' },
          ],
        },
      }),
    } as Response);

    render(<LeagueSwitcher />);
    await screen.findByText('Select a league');

    await user.click(screen.getByRole('button', { name: 'Select a league' }));
    const search = screen.getByRole('searchbox', { name: 'Search leagues' });
    expect(search).toHaveAttribute('enterKeyHint', 'search');

    await user.type(search, 'Bravo');
    // Escape clears the query without closing the popover.
    await user.keyboard('{Escape}');
    expect(search).toHaveValue('');
    expect(screen.getByRole('dialog', { name: 'Select league' })).toBeInTheDocument();

    // Type again and press Enter to select the top match.
    await user.type(search, 'Bravo{Enter}');
    expect(mocks.push).toHaveBeenCalledWith('/leagues/l-2');
    expect(screen.queryByRole('dialog', { name: 'Select league' })).not.toBeInTheDocument();
  });

  it('the trades list filters trades by player, club, or year and offers Clear search on empty', async () => {
    const user = userEvent.setup();
    const shown = [
      {
        tradeId: 't-1',
        year: 2020,
        clubNames: ['Geelong', 'GWS'],
        clubIds: ['gee', 'gws'],
        results: [
          {
            clubId: 'gee',
            clubName: 'Geelong',
            net: 12.4,
            received: ['Jeremy Cameron'],
            receivedValues: [null],
            line: [],
            provisional: false,
            projected: false,
          },
          {
            clubId: 'gws',
            clubName: 'GWS',
            net: -12.4,
            received: ['Pick 13', 'Pick 15'],
            receivedValues: [null, null],
            line: [],
            provisional: false,
            projected: false,
          },
        ],
      },
      {
        tradeId: 't-2',
        year: 2023,
        clubNames: ['Melbourne', 'Adelaide'],
        clubIds: ['mel', 'ade'],
        results: [
          {
            clubId: 'mel',
            clubName: 'Melbourne',
            net: 4.1,
            received: ['Shane McAdam'],
            receivedValues: [null],
            line: [],
            provisional: false,
            projected: false,
          },
          {
            clubId: 'ade',
            clubName: 'Adelaide',
            net: -4.1,
            received: ['Future 2nd'],
            receivedValues: [null],
            line: [],
            provisional: false,
            projected: false,
          },
        ],
      },
    ];

    render(
      <TradesRowsProvider rows={shown}>
        <TradesListPage
          query={{ year: null, club: null, sort: 'newest', trade: null }}
          sourceLabel="Sample values"
          preview={null}
        />
      </TradesRowsProvider>
    );

    const search = screen.getByRole('searchbox', {
      name: 'Search trades by player, club, or year',
    });
    await user.type(search, 'Jeremy Cameron');
    expect(screen.getByText(/Jeremy Cameron/)).toBeInTheDocument();
    expect(screen.queryByText(/Shane McAdam/)).not.toBeInTheDocument();

    await user.clear(search);
    await user.type(search, 'nonexistent');
    expect(screen.getByText('No trades match "nonexistent".')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(screen.getByText(/Jeremy Cameron/)).toBeInTheDocument();
    expect(screen.getByText(/Shane McAdam/)).toBeInTheDocument();
  });

  it('WaiverFAABSystem shows filtered empty state with Clear filters button when search has no matches', async () => {
    const user = userEvent.setup();
    render(
      <WaiverFAABSystem
        budget={{ currentBalance: 100, totalBudget: 100, userTeamName: 'Magpies' }}
        playerPool={{
          availablePlayers: [
            {
              id: 'p1',
              name: 'Marcus Bontempelli',
              position: 'MID',
              team: 'Western Bulldogs',
              stats: {},
            },
          ],
        }}
      />
    );

    const search = screen.getByRole('searchbox', { name: 'Search players' });
    await user.type(search, 'zzzz');

    expect(
      screen.getByRole('heading', { name: 'No free agents match your search' })
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByText('Marcus Bontempelli')).toBeInTheDocument();
  });

  it('DraftHistoryDetailPage filters Rosters tab and shows empty states with Clear search across all tabs', async () => {
    const user = userEvent.setup();
    mocks.fetchApi.mockResolvedValue({
      success: true,
      data: {
        id: 'draft-1',
        name: '2026 Draft',
        leagueId: 'league-1',
        completedAt: '2026-03-01T00:00:00.000Z',
        teamCount: 2,
        totalRounds: 1,
        selectedCategories: ['goals'],
        picksMade: 2,
        totalPicks: 2,
        manualPickCount: 2,
        autoPickCount: 0,
        completionPct: 100,
        firstPick: null,
        lastPick: null,
        rounds: [
          {
            round: 1,
            picks: [
              {
                id: 'pk-1',
                overall: 1,
                round: 1,
                slot: 1,
                auto: false,
                madeAt: '2026-03-01T00:01:00.000Z',
                player: { name: 'Nick Daicos', position: 'MID', club: 'Collingwood' },
                member: { teamName: 'Black & White', displayName: 'Alex' },
              },
              {
                id: 'pk-2',
                overall: 2,
                round: 1,
                slot: 2,
                auto: false,
                madeAt: '2026-03-01T00:02:00.000Z',
                player: { name: 'Isaac Heeney', position: 'FWD', club: 'Sydney' },
                member: { teamName: 'Harbour', displayName: 'Sam' },
              },
            ],
          },
        ],
        participants: [
          {
            id: 'part-1',
            teamName: 'Black & White',
            displayName: 'Alex',
            slot: 1,
            pickCount: 1,
            picks: [
              {
                id: 'pk-1',
                overall: 1,
                round: 1,
                slot: 1,
                auto: false,
                madeAt: '2026-03-01T00:01:00.000Z',
                player: { name: 'Nick Daicos', position: 'MID', club: 'Collingwood' },
                member: { teamName: 'Black & White', displayName: 'Alex' },
              },
            ],
          },
          {
            id: 'part-2',
            teamName: 'Harbour',
            displayName: 'Sam',
            slot: 2,
            pickCount: 1,
            picks: [
              {
                id: 'pk-2',
                overall: 2,
                round: 1,
                slot: 2,
                auto: false,
                madeAt: '2026-03-01T00:02:00.000Z',
                player: { name: 'Isaac Heeney', position: 'FWD', club: 'Sydney' },
                member: { teamName: 'Harbour', displayName: 'Sam' },
              },
            ],
          },
        ],
        timeline: [
          {
            id: 'pk-2',
            overall: 2,
            round: 1,
            slot: 2,
            auto: false,
            madeAt: '2026-03-01T00:02:00.000Z',
            player: { name: 'Isaac Heeney', position: 'FWD', club: 'Sydney' },
            member: { teamName: 'Harbour', displayName: 'Sam' },
          },
          {
            id: 'pk-1',
            overall: 1,
            round: 1,
            slot: 1,
            auto: false,
            madeAt: '2026-03-01T00:01:00.000Z',
            player: { name: 'Nick Daicos', position: 'MID', club: 'Collingwood' },
            member: { teamName: 'Black & White', displayName: 'Alex' },
          },
        ],
      },
    });

    render(<DraftHistoryDetailPage />);
    await screen.findByRole('heading', { name: '2026 Draft' });

    const search = screen.getByRole('searchbox', { name: 'Search picks' });

    // Rounds tab empty state + clear
    await user.type(search, 'nomatch');
    expect(screen.getByText('No picks match "nomatch".')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(screen.getByText('Nick Daicos')).toBeInTheDocument();

    // Rosters tab filters by query and shows empty state when no match
    await user.click(screen.getByRole('tab', { name: 'Rosters' }));
    await user.type(search, 'Heeney');
    expect(screen.getByText('Isaac Heeney')).toBeInTheDocument();
    expect(screen.queryByText('Nick Daicos')).not.toBeInTheDocument();

    await user.clear(search);
    await user.type(search, 'nomatch');
    expect(screen.getByText('No rosters match "nomatch".')).toBeInTheDocument();

    // Timeline tab empty state + clear
    await user.click(screen.getByRole('tab', { name: 'Timeline' }));
    expect(screen.getByText('No picks match "nomatch".')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(screen.getByText('Nick Daicos')).toBeInTheDocument();
  });
});
