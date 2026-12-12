import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { LeagueNotificationBell } from './LeagueNotificationBell';

const mocks = vi.hoisted(() => ({ authenticatedFetch: vi.fn() }));

vi.mock('@/lib/authenticatedFetch', () => ({ authenticatedFetch: mocks.authenticatedFetch }));

const URL = '/api/leagues/league-1/social/notifications';

function json(data: unknown): Response {
  return new Response(JSON.stringify({ success: true, data }), { status: 200 });
}

describe('LeagueNotificationBell', () => {
  beforeEach(() => {
    mocks.authenticatedFetch.mockReset();
    mocks.authenticatedFetch.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url !== URL) throw new Error(`unexpected ${url}`);
      if (init?.method === 'PATCH') return json({ unread: 0 });
      return json({
        unread: 1,
        items: [
          {
            id: 'n-1',
            kind: 'ANNOUNCEMENT',
            title: 'Draft night is Friday',
            actorTeamName: 'Magpies',
            href: '/leagues/league-1/social?view=board&post=post-1',
            createdAt: '2026-12-13T01:00:00.000Z',
            read: false,
          },
        ],
      });
    });
  });

  it('shows the unread count and links each notice to its post', async () => {
    const user = userEvent.setup();
    render(<LeagueNotificationBell leagueId="league-1" currentUserId="user-1" />);

    const bell = await screen.findByRole('button', { name: 'Notifications, 1 unread' });
    await user.click(bell);

    const link = await screen.findByRole('link', { name: /Draft night is Friday/ });
    expect(link).toHaveAttribute('href', '/leagues/league-1/social?view=board&post=post-1');
    expect(link).toHaveTextContent('Unread. Announcement from Magpies');
  });

  it('marks everything read', async () => {
    const user = userEvent.setup();
    render(<LeagueNotificationBell leagueId="league-1" currentUserId="user-1" />);
    await user.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    await screen.findByRole('link', { name: /Draft night is Friday/ });

    await user.click(screen.getByRole('button', { name: 'Mark all read' }));

    await waitFor(() =>
      expect(mocks.authenticatedFetch).toHaveBeenCalledWith(
        URL,
        expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ all: true }) }),
        'user-1'
      )
    );
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark all read' })).not.toBeInTheDocument();
  });
});
