import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { League } from '@/types/leagues';

const authenticatedFetchMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/authenticatedFetch', () => ({
  authenticatedFetch: authenticatedFetchMock,
}));

import { LeaguePlayersResearchPanel } from './LeaguePlayersResearchPanel';

const sampleLeague: League = {
  id: 'league-1',
  name: 'Statly Keeper League',
  code: 'STAT2026',
  type: 'private',
  ownerId: 'owner-1',
  maxTeams: 10,
  categories: ['goals', 'tackles'],
  tradeSettings: { tradeLimit: 10, tradeReview: 'none' },
  waiverWire: { waiverOrder: [], waiverPeriodHours: 24 },
  createdAt: '2026-06-01T00:00:00.000Z',
  status: 'preseason',
};

function makeResearchPayload(
  draft: {
    id: string;
    status: string;
    canWatchlist?: boolean;
    canQueue?: boolean;
  } | null = {
    id: 'draft-1',
    status: 'SCHEDULED',
    canWatchlist: true,
    canQueue: true,
  },
  statSeasons: number[] = [2026, 2025, 2024]
) {
  return {
    success: true,
    data: {
      leagueId: 'league-1',
      seasonYear: 2026,
      selectedCategories: ['goals', 'tackles'],
      categoryDirections: { goals: 'HIGH_WINS', tackles: 'HIGH_WINS' },
      statSeason: 2026,
      statSeasons,
      draft,
      queuePlayerIds: [],
      watchedPlayerIds: [],
      players: [
        {
          id: 'p-daicos',
          name: 'Nick Daicos',
          club: 'Collingwood',
          position: 'DEF/MID',
          previousPosition: 'MID',
          isAvailable: true,
          gamesPlayed: 22,
          statsSeason: 2026,
          stats: { goals: 1.0, tackles: 4.5 },
          seasonTotals: { goals: 22, tackles: 99 },
          statlyZScore: 4.2,
          statlyZBreakdown: [
            { category: 'goals', value: 1.0, zScore: 1.2 },
            { category: 'tackles', value: 4.5, zScore: 3.0 },
          ],
          statlyZMissingCategories: [],
          recentSeasons: [
            {
              season: 2026,
              club: 'Collingwood',
              gamesPlayed: 22,
              stats: { goals: 1.0, tackles: 4.5 },
              seasonTotals: { goals: 22, tackles: 99 },
              statlyZScore: 4.2,
              statlyZBreakdown: [
                { category: 'goals', value: 1.0, zScore: 1.2 },
                { category: 'tackles', value: 4.5, zScore: 3.0 },
              ],
              statlyZMissingCategories: [],
            },
            {
              season: 2025,
              club: 'Collingwood',
              gamesPlayed: 23,
              stats: { goals: 0.9, tackles: 4.0 },
              seasonTotals: { goals: 21, tackles: 92 },
              statlyZScore: 3.1,
              statlyZBreakdown: [],
              statlyZMissingCategories: [],
            },
            {
              season: 2024,
              club: 'Collingwood',
              gamesPlayed: 23,
              stats: { goals: 0.8, tackles: 3.8 },
              seasonTotals: { goals: 18, tackles: 87 },
              statlyZScore: 2.5,
              statlyZBreakdown: [],
              statlyZMissingCategories: [],
            },
          ],
        },
      ],
    },
  };
}

describe('LeaguePlayersResearchPanel', () => {
  beforeAll(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  beforeEach(() => {
    authenticatedFetchMock.mockReset();
  });

  it('loads league-scored multi-year player research and syncs Watchlist and Pre-draft queue to the active draft', async () => {
    authenticatedFetchMock
      .mockResolvedValueOnce({
        ok: true,
        json: async () => makeResearchPayload(),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true, data: { watchlistItem: { playerId: 'p-daicos' } } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true, data: { queue: [{ playerId: 'p-daicos', rank: 1 }] } }),
      });

    render(<LeaguePlayersResearchPanel league={sampleLeague} currentUserId="user-1" />);

    expect(await screen.findByText('Nick Daicos')).toBeInTheDocument();
    expect(screen.getByText('Was MID')).toBeInTheDocument();

    // Watch player from league view
    fireEvent.click(screen.getByRole('button', { name: 'Watch Nick Daicos' }));
    await waitFor(() => {
      expect(authenticatedFetchMock).toHaveBeenCalledWith(
        '/api/drafts/draft-1/watchlist',
        expect.objectContaining({ method: 'POST' }),
        'user-1'
      );
    });

    // Queue player from league view
    fireEvent.click(screen.getByRole('button', { name: 'Queue Nick Daicos' }));
    await waitFor(() => {
      expect(authenticatedFetchMock).toHaveBeenCalledWith(
        '/api/drafts/draft-1/pre-queue',
        expect.objectContaining({
          method: 'PUT',
          body: JSON.stringify({ queue: [{ playerId: 'p-daicos', rank: 1 }] }),
        }),
        'user-1'
      );
    });

    // Compare button opens the 3-year side-by-side drawer
    fireEvent.click(screen.getByRole('button', { name: 'Compare Nick Daicos across seasons' }));
    const drawer = screen.getByRole('dialog', { name: 'Nick Daicos' });
    expect(within(drawer).getByText('Multi-year comparison')).toBeInTheDocument();
  });

  it('shows full research before a draft is scheduled and explains when shortlist sync unlocks', async () => {
    authenticatedFetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => makeResearchPayload(null),
    });

    render(<LeaguePlayersResearchPanel league={sampleLeague} currentUserId="user-1" />);

    expect(await screen.findByText('Nick Daicos')).toBeInTheDocument();
    expect(
      screen.getByText(
        /Watchlist and pre-draft queue unlock once your commissioner schedules the draft/i
      )
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Compare Nick Daicos across seasons' })
    ).toBeInTheDocument();
  });

  it('keeps watchlist active while hiding queue controls for a non-drafting Bloodsucker member', async () => {
    authenticatedFetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () =>
        makeResearchPayload({
          id: 'draft-1',
          status: 'SCHEDULED',
          canWatchlist: true,
          canQueue: false,
        }),
    });

    render(<LeaguePlayersResearchPanel league={sampleLeague} currentUserId="user-1" />);

    expect(await screen.findByText('Nick Daicos')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Watch Nick Daicos' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Queue Nick Daicos' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Manage pre-draft queue/i)).not.toBeInTheDocument();
  });

  it('surfaces an inline error alert when loading an older uncached season fails while keeping the loaded pool visible', async () => {
    authenticatedFetchMock
      .mockResolvedValueOnce({
        ok: true,
        json: async () =>
          makeResearchPayload(
            { id: 'draft-1', status: 'SCHEDULED', canWatchlist: true, canQueue: true },
            [2026, 2025, 2024, 2023]
          ),
      })
      .mockResolvedValueOnce({
        ok: false,
        json: async () => ({
          success: false,
          error: { message: '2023 season stats are temporarily unavailable.' },
        }),
      });

    render(<LeaguePlayersResearchPanel league={sampleLeague} currentUserId="user-1" />);

    expect(await screen.findByText('Nick Daicos')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Stats season'), { target: { value: '2023' } });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '2023 season stats are temporarily unavailable.'
    );
    expect(screen.getByText('Nick Daicos')).toBeInTheDocument();
  });
});
