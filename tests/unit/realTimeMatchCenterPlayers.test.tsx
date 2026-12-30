import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const player = {
  id: 'ply_nick_daicos',
  playerId: 'player-nick' as string | null,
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

const live = vi.hoisted(() => ({ playerStats: [] as unknown[] }));

vi.mock('@/hooks/useLiveData', () => ({
  useLiveData: () => ({
    playerStats: live.playerStats,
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
  beforeEach(() => {
    live.playerStats = [player];
  });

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
      '/players/player-nick'
    );
    expect(valueFor('CL')).toBe('6');
    expect(valueFor('T')).toBe('-');
    expect(valueFor('CP')).toBe('12');
    expect(valueFor('HO')).toBe('-');
    expect(screen.queryByText('Fantasy Pts')).toBeNull();
    expect(screen.queryByText('Top Performers')).toBeNull();
  });

  it('lists every live player by name, links only those with a page, and finds one by name or club', () => {
    live.playerStats = Array.from({ length: 30 }, (_, index) => ({
      ...player,
      id: `ply_${index}`,
      playerId: null,
      name: `Player ${String(30 - index).padStart(2, '0')}`,
      team: index === 0 ? 'Geelong' : 'Collingwood',
    }));
    render(<RealTimeMatchCenter />);
    fireEvent.click(screen.getByRole('tab', { name: /Players/ }));

    const names = () => screen.getAllByRole('rowheader').map((cell) => cell.textContent);
    expect(names()).toHaveLength(30);
    expect(names()[0]).toContain('Player 01');
    expect(screen.queryByRole('link', { name: 'Player 01' })).toBeNull();

    const search = screen.getByRole('searchbox', { name: 'Search live players by name or club' });
    fireEvent.change(search, { target: { value: 'geel' } });
    expect(names()).toHaveLength(1);
    fireEvent.change(search, { target: { value: 'nobody' } });
    expect(screen.getByText('No live player matches that search.')).toBeVisible();
  });
});

describe('Match Centre matches tab', () => {
  it('shows the round with each match linked to its page, and the way to every round', () => {
    render(
      <RealTimeMatchCenter
        round={{
          season: 2026,
          round: 24,
          finalsWeek: null,
          timesSet: true,
          matches: [
            {
              matchUid: '2026-R24-GEE-HAW',
              homeTeam: 'Geelong',
              awayTeam: 'Hawthorn',
              venue: 'M.C.G.',
              startTimeUtc: '2026-08-20T09:30:00.000Z',
              score: { state: 'final', homePoints: 90, awayPoints: 71, clock: null },
            },
          ],
        }}
      />
    );

    expect(screen.getByRole('heading', { name: 'Round 24' })).toBeVisible();
    const match = screen.getByRole('link', { name: /Geelong.*Hawthorn/s });
    expect(match).toHaveAttribute('href', '/fixture/2026-r24-gee-haw');
    expect(match).toHaveTextContent('90');
    expect(screen.getByRole('link', { name: 'All rounds' })).toHaveAttribute('href', '/fixture');
  });

  it('points to the fixture when no round could be read', () => {
    render(<RealTimeMatchCenter />);
    expect(screen.getByRole('link', { name: 'Open the AFL fixture' })).toHaveAttribute(
      'href',
      '/fixture'
    );
  });
});
