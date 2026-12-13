import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const authenticatedFetchMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/authenticatedFetch', () => ({
  authenticatedFetch: authenticatedFetchMock,
}));

import { GlobalNotificationBell } from './GlobalNotificationBell';

describe('GlobalNotificationBell', () => {
  beforeEach(() => {
    authenticatedFetchMock.mockReset();
  });

  it('loads cross-league notifications, displays unread badge, and marks all read', async () => {
    const user = userEvent.setup();
    authenticatedFetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === '/api/notifications' && (!init?.method || init.method === 'GET')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              unread: 2,
              items: [
                {
                  id: 'n-1',
                  leagueId: 'league-1',
                  leagueName: 'AFL Legends',
                  kind: 'ANNOUNCEMENT',
                  title: 'Draft starts tonight',
                  href: '/leagues/league-1/social?view=board&post=post-1',
                  createdAt: '2026-04-10T10:00:00.000Z',
                  read: false,
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url === '/api/notifications' && init?.method === 'PATCH') {
        return new Response(JSON.stringify({ success: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(<GlobalNotificationBell currentUserId="user-1" />);

    const trigger = await screen.findByRole('button', { name: 'All notifications, 2 unread' });
    await user.click(trigger);

    expect(await screen.findByText('Draft starts tonight')).toBeInTheDocument();
    expect(screen.getByText(/AFL Legends · Announcement/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Mark all read' }));

    await waitFor(() => {
      expect(authenticatedFetchMock).toHaveBeenCalledWith(
        '/api/notifications',
        expect.objectContaining({ method: 'PATCH' }),
        'user-1'
      );
    });
    expect(screen.getByRole('button', { name: 'All notifications' })).toBeInTheDocument();
  });
});
