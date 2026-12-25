import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const player = {
  id: 'ply_nick_daicos',
  name: 'Nick Daicos',
  team: 'Collingwood',
  position: '',
  categories: {
    goals: 2,
    scoreInvolvements: 7,
    metresGained: 480,
    contestedPossessions: 12,
    clearances: 6,
    tackles: null,
    intercepts: 1,
    contestedMarks: 0,
    disposalEffPct: 81.5,
  },
  hitouts: null,
  round: 3,
  season: 2026,
  lastUpdated: '2026-04-01T00:00:00Z',
  source: 'footywire',
};

vi.mock('@/hooks/useLiveData', () => ({
  useLiveData: () => ({
    playerStats: [player],
    liveMatches: [],
    isLive: true,
    lastUpdate: null,
    isLoading: false,
    error: null,
    refresh: vi.fn(),
  }),
}));

import RealTimeMatchCenter from '@/components/advanced/RealTimeMatchCenter';

describe('Match Centre players tab', () => {
  it('lists the nine categories in a table, "-" for an unreported stat, and no points score', async () => {
    render(<RealTimeMatchCenter />);
    fireEvent.click(screen.getByRole('tab', { name: /Players/ }));

    const table = await screen.findByRole('table', { name: /Live player stats/ });
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((cell) => cell.textContent);
    const row = within(table).getByRole('row', { name: /Nick Daicos/ });
    const cells = within(row).getAllByRole('cell');
    const valueFor = (label: string) => cells[headers.indexOf(label) - 1]?.textContent;

    expect(within(row).getByRole('link', { name: 'Nick Daicos' })).toHaveAttribute(
      'href',
      '/players/ply_nick_daicos'
    );
    expect(valueFor('CL')).toBe('6');
    expect(valueFor('T')).toBe('-');
    expect(valueFor('CP')).toBe('12');
    expect(valueFor('HO')).toBe('-');
    expect(screen.queryByText('Fantasy Pts')).toBeNull();
    expect(screen.queryByText('Top Performers')).toBeNull();
  });
});
