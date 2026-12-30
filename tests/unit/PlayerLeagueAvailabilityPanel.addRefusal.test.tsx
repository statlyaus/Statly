import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const fetchMock = vi.hoisted(() => vi.fn());

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { uid: 'user-1' }, loading: false }),
}));

vi.mock('@/lib/authenticatedFetch', () => ({
  authenticatedFetch: fetchMock,
}));

import { PlayerLeagueAvailabilityPanel } from '@/components/players/PlayerLeagueAvailabilityPanel';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('PlayerLeagueAvailabilityPanel add refusal', () => {
  it('shows the server’s reason when the add is refused', async () => {
    fetchMock.mockImplementation(async (url: string) => {
      if (url.includes('/availability')) {
        return json({
          success: true,
          data: {
            playerId: 'player-1',
            generatedAt: new Date().toISOString(),
            leagues: [
              {
                leagueId: 'league-1',
                leagueName: 'League One',
                teamName: 'My Team',
                status: 'free-agent',
                statusLabel: 'Free agent',
                action: { type: 'add', label: 'Add', href: '/leagues/league-1' },
              },
            ],
          },
        });
      }
      return json(
        {
          success: false,
          error: {
            message: 'Your roster is full (26 of 26). Drop a player first.',
            code: 'ROSTER_FULL',
          },
        },
        422
      );
    });

    render(<PlayerLeagueAvailabilityPanel playerId="player-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add in League One' }));

    expect(
      await screen.findByText('Your roster is full (26 of 26). Drop a player first.')
    ).toBeInTheDocument();
  });

  it('links to the draft and counts nothing available before a league has drafted', async () => {
    fetchMock.mockImplementation(async () =>
      json({
        success: true,
        data: {
          playerId: 'player-1',
          generatedAt: new Date().toISOString(),
          leagues: [
            {
              leagueId: 'league-1',
              leagueName: 'League One',
              teamName: 'My Team',
              status: 'closed',
              statusLabel: 'Before the draft',
              statusDetail:
                'Adds, waiver claims and trades open once the league draft is complete.',
              action: { type: 'league', label: 'View draft', href: '/leagues/league-1?tab=draft' },
            },
          ],
        },
      })
    );

    render(<PlayerLeagueAvailabilityPanel playerId="player-1" />);

    expect(await screen.findByRole('link', { name: 'View draft in League One' })).toHaveAttribute(
      'href',
      '/leagues/league-1?tab=draft'
    );
    expect(screen.getByText('0 available')).toBeInTheDocument();
    expect(screen.getByText('0 waiver / 0 owned / 1 closed')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add/ })).not.toBeInTheDocument();
  });
});
