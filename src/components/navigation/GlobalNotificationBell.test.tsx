import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const authenticatedFetchMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/authenticatedFetch', () => ({
  authenticatedFetch: authenticatedFetchMock,
}));

const address = vi.hoisted(() => ({ pathname: '/dashboard' }));
vi.mock('next/navigation', () => ({ usePathname: () => address.pathname }));

import { GlobalNotificationBell } from './GlobalNotificationBell';

describe('GlobalNotificationBell', () => {
  beforeEach(() => {
    authenticatedFetchMock.mockReset();
    address.pathname = '/dashboard';
    document.cookie = 'statly_last_league_id=; max-age=0; path=/';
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
              toReview: 0,
              reports: [],
              leagues: [],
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

    const trigger = await screen.findByRole('button', { name: 'Notifications, 2 unread' });
    await user.click(trigger);

    expect(await screen.findByText('Draft starts tonight')).toBeInTheDocument();
    expect(screen.getByText('Announcement · AFL Legends')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Mark all read' }));

    await waitFor(() => {
      expect(authenticatedFetchMock).toHaveBeenCalledWith(
        '/api/notifications',
        expect.objectContaining({ method: 'PATCH' }),
        'user-1'
      );
    });
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument();
  });

  const notice = (id: string, read = false) => ({
    id,
    leagueId: 'league-1',
    leagueName: 'AFL Legends',
    kind: 'REPLY',
    title: `Notice ${id}`,
    actorTeamName: 'Hard Ball Gets',
    href: '/leagues/league-1/social',
    createdAt: '2026-04-10T10:00:00.000Z',
    read,
  });
  const listed = (unread: number, items: unknown[], leagues: unknown[] = []) =>
    new Response(
      JSON.stringify({ success: true, data: { unread, items, toReview: 0, reports: [], leagues } }),
      { status: 200 }
    );
  const refused = () => new Response('{}', { status: 503 });

  it('counts an opened notice as read, never below zero, and asks past the cache', async () => {
    const user = userEvent.setup();
    authenticatedFetchMock.mockImplementation(async (_url: string, init?: RequestInit) =>
      init?.method === 'PATCH' ? listed(0, []) : listed(1, [notice('a'), notice('b')])
    );
    render(<GlobalNotificationBell currentUserId="user-1" />);
    await user.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    expect(authenticatedFetchMock).toHaveBeenCalledWith(
      '/api/notifications',
      { cache: 'no-store' },
      'user-1'
    );

    // Reopening asks again; that answer never comes, so the count shown is the bell's own.
    authenticatedFetchMock.mockImplementation((_url: string, init?: RequestInit) =>
      init?.method === 'PATCH' ? Promise.resolve(listed(0, [])) : new Promise(() => {})
    );
    for (const id of ['a', 'b']) {
      const link = screen.getByRole('link', { name: new RegExp(`Notice ${id}`) });
      link.addEventListener('click', (event) => event.preventDefault());
      await user.click(link);
      expect(authenticatedFetchMock).toHaveBeenCalledWith(
        '/api/notifications',
        expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ ids: [id] }) }),
        'user-1'
      );
      expect(screen.queryByRole('link', { name: /Notice/ })).not.toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Notifications' }));
    }
  });

  it("shows the server's read state again when marking read is refused", async () => {
    const user = userEvent.setup();
    authenticatedFetchMock.mockImplementation(async (_url: string, init?: RequestInit) =>
      init?.method === 'PATCH' ? refused() : listed(1, [notice('a')])
    );
    render(<GlobalNotificationBell currentUserId="user-1" />);
    await user.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));

    await user.click(screen.getByRole('button', { name: 'Mark all read' }));

    expect(
      await screen.findByRole('button', { name: 'Notifications, 1 unread' })
    ).toBeInTheDocument();
  });

  it('shows notices as unread again when marking read and the reload both fail', async () => {
    const user = userEvent.setup();
    authenticatedFetchMock.mockImplementation(async () => listed(1, [notice('a')]));
    render(<GlobalNotificationBell currentUserId="user-1" />);
    await user.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    await act(async () => {});

    authenticatedFetchMock.mockImplementation(async () => refused());
    await user.click(screen.getByRole('button', { name: 'Mark all read' }));

    expect(
      await screen.findByRole('button', { name: 'Notifications, 1 unread' })
    ).toBeInTheDocument();
  });

  it('keeps the loaded list when a refresh fails', async () => {
    const user = userEvent.setup();
    authenticatedFetchMock.mockResolvedValueOnce(listed(1, [notice('a')]));
    authenticatedFetchMock.mockImplementation(async () => refused());
    render(<GlobalNotificationBell currentUserId="user-1" />);

    await user.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));
    await waitFor(() => expect(authenticatedFetchMock).toHaveBeenCalledTimes(2));
    await act(async () => {});

    expect(screen.getByRole('link', { name: /Notice a/ })).toBeInTheDocument();
    expect(screen.queryByText('Could not load notifications right now.')).not.toBeInTheDocument();
  });

  it('announces loading and a first load that fails', async () => {
    const user = userEvent.setup();
    let answer!: (response: Response) => void;
    authenticatedFetchMock.mockReturnValue(
      new Promise<Response>((resolve) => {
        answer = resolve;
      })
    );
    render(<GlobalNotificationBell currentUserId="user-1" />);
    await user.click(screen.getByRole('button', { name: 'Notifications' }));

    expect(screen.getByRole('status')).toHaveTextContent('Loading notifications…');
    await act(async () => answer(refused()));
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load notifications right now.');
  });

  it('says which notices are unread in words', async () => {
    const user = userEvent.setup();
    authenticatedFetchMock.mockImplementation(async () =>
      listed(1, [notice('a'), notice('b', true)])
    );
    render(<GlobalNotificationBell currentUserId="user-1" />);
    await user.click(await screen.findByRole('button', { name: 'Notifications, 1 unread' }));

    expect(screen.getByRole('link', { name: /Notice a/ })).toHaveTextContent(
      'Unread. Notice aReply from Hard Ball Gets · AFL Legends'
    );
    expect(screen.getByRole('link', { name: /Notice b/ })).not.toHaveTextContent('Unread');
  });

  it('keeps reports to review counted until they are handled, and links to them', async () => {
    const user = userEvent.setup();
    authenticatedFetchMock.mockImplementation(async () =>
      Response.json({
        success: true,
        data: {
          unread: 0,
          items: [],
          toReview: 2,
          leagues: [],
          reports: [
            {
              id: 'reports-to-review:league-1',
              leagueId: 'league-1',
              leagueName: 'AFL Legends',
              kind: 'REPORT',
              title: '2 reports to review',
              href: '/leagues/league-1/social/reports',
              createdAt: '2026-04-10T10:00:00.000Z',
              read: false,
            },
          ],
        },
      })
    );
    render(<GlobalNotificationBell currentUserId="user-1" />);

    await user.click(await screen.findByRole('button', { name: 'Notifications, 2 unread' }));
    const link = await screen.findByRole('link', { name: /2 reports to review/ });
    expect(link).toHaveAttribute('href', '/leagues/league-1/social/reports');
    expect(screen.queryByRole('button', { name: 'Mark all read' })).not.toBeInTheDocument();

    link.addEventListener('click', (event) => event.preventDefault());
    await user.click(link);
    expect(authenticatedFetchMock.mock.calls.some(([, init]) => init?.method === 'PATCH')).toBe(
      false
    );
  });

  it('says what will show up here when there are no notices', async () => {
    const user = userEvent.setup();
    authenticatedFetchMock.mockImplementation(async () => listed(0, []));
    render(<GlobalNotificationBell currentUserId="user-1" />);
    await user.click(screen.getByRole('button', { name: 'Notifications' }));

    expect(
      await screen.findByText(
        'Announcements, trade offers, waiver results, mentions and replies will show up here.'
      )
    ).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Notification settings/ })).not.toBeInTheDocument();
  });

  it('opens the switches of the league on the page, then of the one last opened', async () => {
    const user = userEvent.setup();
    const leagues = [
      { id: 'league-a', name: 'Anzac' },
      { id: 'league-b', name: 'Bush footy' },
      { id: 'league-c', name: 'Coast' },
    ];
    authenticatedFetchMock.mockImplementation(async () => listed(0, [], leagues));
    document.cookie = 'statly_last_league_id=league-b; path=/';
    const { rerender } = render(<GlobalNotificationBell currentUserId="user-1" />);
    await user.click(screen.getByRole('button', { name: 'Notifications' }));

    expect(
      await screen.findByRole('link', { name: 'Notification settings for Bush footy' })
    ).toHaveAttribute('href', '/leagues/league-b?tab=team-settings');

    address.pathname = '/leagues/league-c/social';
    rerender(<GlobalNotificationBell currentUserId="user-1" />);
    expect(
      await screen.findByRole('link', { name: 'Notification settings for Coast' })
    ).toHaveAttribute('href', '/leagues/league-c?tab=team-settings');
  });

  it('asks again on a new page, which may have settled what a notice is about', async () => {
    authenticatedFetchMock.mockImplementation(async () => listed(1, [notice('a')]));
    const { rerender } = render(<GlobalNotificationBell currentUserId="user-1" />);
    await screen.findByRole('button', { name: 'Notifications, 1 unread' });

    authenticatedFetchMock.mockImplementation(async () => listed(0, [notice('a', true)]));
    address.pathname = '/leagues/league-1';
    rerender(<GlobalNotificationBell currentUserId="user-1" />);

    expect(await screen.findByRole('button', { name: 'Notifications' })).toBeInTheDocument();
  });
});
