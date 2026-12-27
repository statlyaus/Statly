import { render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fetchApi = vi.hoisted(() => vi.fn());

vi.mock('@/lib/api', () => ({ fetchApi }));
vi.mock('@/components/players/PlayerSummaryCard', () => ({ default: () => null }));
vi.mock('@/components/matchLogs/MatchLogTable', () => ({ default: () => null }));
vi.mock('@/components/players/PlayerChart', () => ({ default: () => null }));
vi.mock('@/components/players/PlayerLeagueAvailabilityPanel', () => ({
  PlayerLeagueAvailabilityPanel: () => null,
}));
vi.mock('@/components/league/LeagueSocialDiscussButton', () => ({
  LeagueSocialDiscussButton: () => null,
}));

import { PlayerDetail } from '@/components/players/PlayerDetail';

// getPlayerDetail fills `stats` with stored season totals (Prisma PlayerSeasonStat), so the
// player record is not a per-game basis.
const player = {
  id: 'nick-daicos',
  name: 'Nick Daicos',
  team: 'Collingwood',
  games: 20,
  goals: 3,
  stats: { goals: 3, disposals: 35 },
};

function categoryCell(label: string): HTMLElement {
  const profile = screen.getByRole('heading', { name: 'Category profile' }).parentElement!;
  return within(profile).getByText(label).parentElement!;
}

describe('PlayerDetail category profile', () => {
  beforeEach(() => {
    fetchApi.mockReset();
  });

  it('does not present the player record as a season profile when there are no match logs', async () => {
    fetchApi.mockResolvedValue({ success: true, data: [] });

    render(<PlayerDetail player={player} />);

    // Header badge (once loaded) and Decision hub badge.
    await waitFor(() => expect(screen.getAllByText('No match data')).toHaveLength(2));
    expect(screen.queryByText('Season profile')).toBeNull();
    expect(within(categoryCell('Goals')).getByText('-')).toBeTruthy();
    expect(within(categoryCell('Contested Marks')).getByText('-')).toBeTruthy();
  });

  it('shows per-game averages over the match logs', async () => {
    fetchApi.mockResolvedValue({
      success: true,
      data: [
        {
          season: 2026,
          round: 2,
          opponent: 'Carlton',
          stats: {
            goals: 4,
            contested_marks: 3,
            metres_gained: 420,
            disposals: 30,
            effective_disposals: 24,
            disposal_efficiency: 80,
          },
        },
        {
          season: 2026,
          round: 1,
          opponent: 'Geelong',
          stats: {
            goals: 2,
            contested_marks: 1,
            metres_gained: 380,
            disposals: 10,
            effective_disposals: 5,
            disposal_efficiency: 50,
          },
        },
      ],
    });

    render(<PlayerDetail player={player} />);

    expect(await screen.findByText('Per-game averages')).toBeTruthy();
    expect(within(categoryCell('Goals')).getByText('3.0')).toBeTruthy();
    expect(within(categoryCell('Contested Marks')).getByText('2.0')).toBeTruthy();
    expect(within(categoryCell('Metres Gained')).getByText('400')).toBeTruthy();
    // 29 effective from 40 disposals, not the 65% the two games average to.
    expect(within(categoryCell('Disposal Efficiency %')).getByText('72.5%')).toBeTruthy();
  });

  it('profiles the nine league categories', async () => {
    fetchApi.mockResolvedValue({ success: true, data: [] });

    render(<PlayerDetail player={player} />);

    await waitFor(() => expect(screen.getAllByText('No match data')).toHaveLength(2));
    for (const label of [
      'Goals',
      'Score Involvements',
      'Metres Gained',
      'Contested Possessions',
      'Clearances',
      'Tackles',
      'Intercepts',
      'Contested Marks',
      'Disposal Efficiency %',
    ]) {
      expect(categoryCell(label)).toBeTruthy();
    }
    const profile = screen.getByRole('heading', { name: 'Category profile' }).parentElement!;
    expect(within(profile).queryByText('Disposals')).toBeNull();
    expect(within(profile).queryByText('Hitouts')).toBeNull();
  });

  it('renders signed Statly Z metrics, floor-to-ceiling range, and category Z takeaways', async () => {
    fetchApi.mockResolvedValue({
      success: true,
      data: [
        {
          season: 2026,
          round: 4,
          opponent: 'West Coast',
          statlyZScore: 2.4,
          totalValue: 2.4,
          categoryZScores: { intercepts: 1.4, goals: -0.6 },
          stats: { goals: 0, intercepts: 6 },
        },
        {
          season: 2026,
          round: 3,
          opponent: 'Carlton',
          statlyZScore: -1.2,
          totalValue: -1.2,
          categoryZScores: { intercepts: 0.8, goals: -0.6 },
          stats: { goals: 0, intercepts: 4 },
        },
      ],
    });

    render(<PlayerDetail player={player} />);

    expect(await screen.findByText('Per-game averages')).toBeTruthy();
    expect(screen.getByText('-1.2 to +2.4')).toBeTruthy();
    expect(screen.getByText('Intercepts (+1.10 Z)')).toBeTruthy();
    expect(screen.getByText('Goals (-0.60 Z)')).toBeTruthy();
  });
});
