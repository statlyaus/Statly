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
        toReview: 0,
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

  it('keeps reports to review counted after everything is read, or the item is opened', async () => {
    const notice = {
      id: 'n-1',
      kind: 'MENTION',
      title: 'Nice pick @Hawks',
      actorTeamName: 'Magpies',
      href: '/leagues/league-1/social?view=chat',
      createdAt: '2026-12-13T01:00:00.000Z',
      read: false,
    };
    mocks.authenticatedFetch.mockImplementation(async (_url: string, init?: RequestInit) =>
      init?.method === 'PATCH'
        ? json({ unread: 2 })
        : json({
            unread: 3,
            toReview: 2,
            items: [
              {
                id: 'reports-to-review',
                kind: 'REPORT',
                title: '2 reports to review',
                actorTeamName: null,
                href: '/leagues/league-1/social/reports',
                createdAt: '2026-12-14T01:00:00.000Z',
                read: false,
              },
              notice,
            ],
          })
    );
    const user = userEvent.setup();
    render(<LeagueNotificationBell leagueId="league-1" currentUserId="user-1" />);
    await user.click(await screen.findByRole('button', { name: 'Notifications, 3 unread' }));

    await user.click(await screen.findByRole('button', { name: 'Mark all read' }));
    expect(screen.getByRole('button', { name: 'Notifications, 2 unread' })).toBeInTheDocument();
    // Nothing is left that reading could clear.
    expect(screen.queryByRole('button', { name: 'Mark all read' })).not.toBeInTheDocument();

    const link = screen.getByRole('link', { name: /2 reports to review/ });
    expect(link).toHaveAttribute('href', '/leagues/league-1/social/reports');
    link.addEventListener('click', (event) => event.preventDefault());
    mocks.authenticatedFetch.mockClear();
    await user.click(link);
    expect(mocks.authenticatedFetch).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Notifications, 2 unread' })).toBeInTheDocument();
  });
});
