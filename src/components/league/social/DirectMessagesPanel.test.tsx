import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createDirectMessageSchema } from '@/server/leagues/social/socialValidation';

import DirectMessagesPanel from './DirectMessagesPanel';

const authenticatedFetchMock = vi.fn();

vi.mock('@/lib/authenticatedFetch', () => ({
  authenticatedFetch: (...args: unknown[]) => authenticatedFetchMock(...args),
}));

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const baseProps = {
  leagueId: 'league-1',
  currentUserId: 'user-1',
  canPublish: true,
  canManage: false,
  mutedUntil: null,
  mentionableMembers: [
    { memberId: 'member-2', teamName: 'Geelong Cats FC' },
    { memberId: 'member-3', teamName: 'Melbourne Demons FC' },
  ],
  onReportMessage: vi.fn().mockResolvedValue(undefined),
  onReportCoach: vi.fn().mockResolvedValue(undefined),
  onBlockCoach: vi.fn().mockResolvedValue(undefined),
};

describe('DirectMessagesPanel', () => {
  beforeEach(() => {
    authenticatedFetchMock.mockReset();
  });

  it('lists existing direct messages, opens a thread, and marks it read', async () => {
    const user = userEvent.setup();
    authenticatedFetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/social/conversations') && (!init || !init.method)) {
        return jsonResponse({
          success: true,
          data: {
            leagueId: 'league-1',
            seasonId: 'season-1',
            latestSequence: 5,
            conversations: [
              {
                kind: 'league',
                id: 'conv-league',
                lastMessage: null,
                unread: 0,
                latestSequence: 2,
                latestActivityAt: null,
              },
              {
                kind: 'dm',
                id: 'conv-dm-1',
                otherCoach: {
                  memberId: 'member-2',
                  userId: 'user-2',
                  displayName: 'Alex Coach',
                  teamName: 'Geelong Cats FC',
                },
                isFormerMember: false,
                lastMessage: {
                  id: 'msg-1',
                  leagueId: 'league-1',
                  seasonId: 'season-1',
                  type: 'member',
                  content: 'Keen to trade Bont?',
                  author: {
                    userId: 'user-2',
                    displayName: 'Alex Coach',
                    teamName: 'Geelong Cats FC',
                  },
                  createdAt: '2026-04-10T10:00:00.000Z',
                  moderationStatus: 'active',
                  isOwn: false,
                },
                unread: 2,
                latestSequence: 5,
                latestActivityAt: '2026-04-10T10:00:00.000Z',
              },
            ],
          },
        });
      }
      if (url.endsWith('/conversations/conv-dm-1/messages')) {
        return jsonResponse({
          success: true,
          data: {
            items: [
              {
                id: 'msg-1',
                leagueId: 'league-1',
                seasonId: 'season-1',
                type: 'member',
                content: 'Keen to trade Bont?',
                author: {
                  userId: 'user-2',
                  displayName: 'Alex Coach',
                  teamName: 'Geelong Cats FC',
                },
                createdAt: '2026-04-10T10:00:00.000Z',
                moderationStatus: 'active',
                isOwn: false,
              },
            ],
            nextCursor: null,
          },
        });
      }
      if (url.endsWith('/conversations/conv-dm-1/read') && init?.method === 'POST') {
        return jsonResponse({
          success: true,
          data: { conversationId: 'conv-dm-1', sequence: 5 },
        });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(<DirectMessagesPanel {...baseProps} />);

    expect(await screen.findByText('Geelong Cats FC')).toBeInTheDocument();
    expect(screen.getByText('Keen to trade Bont?')).toBeInTheDocument();
    expect(screen.getByText('2 unread')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^Geelong Cats FC/i }));

    expect(await screen.findByRole('textbox', { name: 'Message Geelong Cats FC' })).toBeVisible();
    await waitFor(() => {
      expect(authenticatedFetchMock).toHaveBeenCalledWith(
        '/api/leagues/league-1/social/conversations/conv-dm-1/read',
        expect.objectContaining({ method: 'POST' }),
        'user-1'
      );
    });

    expect(screen.getByRole('link', { name: 'Geelong Cats FC' })).toHaveAttribute(
      'href',
      '/leagues/league-1/teams/member-2'
    );
    // The thread's options are a menu: Escape gives focus back, and a press elsewhere closes it.
    const options = screen.getByRole('button', { name: 'Options for Geelong Cats FC' });
    const hide = { name: 'Hide conversation with Geelong Cats FC' };
    await user.click(options);
    expect(screen.getByRole('button', hide)).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('button', hide)).not.toBeInTheDocument();
    expect(options).toHaveFocus();
    await user.click(options);
    await user.click(screen.getByText('Keen to trade Bont?'));
    expect(screen.queryByRole('button', hide)).not.toBeInTheDocument();
  });

  it('keeps a message that was not sent, for that coach only', async () => {
    const user = userEvent.setup();
    localStorage.clear();
    authenticatedFetchMock.mockImplementation(async () =>
      jsonResponse({
        success: true,
        data: { leagueId: 'league-1', seasonId: 'season-1', latestSequence: 0, conversations: [] },
      })
    );
    const openBox = async (teamName: string) => {
      const { unmount } = render(<DirectMessagesPanel {...baseProps} seasonId="season-1" />);
      await user.click(await screen.findByRole('button', { name: /new (direct )?message/i }));
      await user.click(await screen.findByRole('button', { name: new RegExp(teamName) }));
      return {
        box: await screen.findByRole('textbox', { name: `Message ${teamName}` }),
        unmount,
      };
    };

    const first = await openBox('Geelong Cats FC');
    await user.type(first.box, 'Half a thought');
    first.unmount();
    const other = await openBox('Melbourne Demons FC');
    expect(other.box).toHaveValue('');
    other.unmount();
    expect((await openBox('Geelong Cats FC')).box).toHaveValue('Half a thought');
  });

  it('stops typing at the longest message the server takes', async () => {
    const user = userEvent.setup();
    localStorage.clear();
    authenticatedFetchMock.mockImplementation(async () =>
      jsonResponse({
        success: true,
        data: { leagueId: 'league-1', seasonId: 'season-1', latestSequence: 0, conversations: [] },
      })
    );
    render(<DirectMessagesPanel {...baseProps} />);
    await user.click(await screen.findByRole('button', { name: /new (direct )?message/i }));
    await user.click(await screen.findByRole('button', { name: /Geelong Cats FC/ }));
    const box = await screen.findByRole<HTMLTextAreaElement>('textbox', {
      name: 'Message Geelong Cats FC',
    });

    const accepts = (length: number) =>
      createDirectMessageSchema.safeParse({
        memberId: 'member-2',
        content: 'a'.repeat(length),
        idempotencyKey: 'dm:12345678',
      }).success;
    expect(accepts(box.maxLength)).toBe(true);
    expect(accepts(box.maxLength + 1)).toBe(false);
  });

  it('starts a brand new DM via the coach picker and sends the first message via /direct', async () => {
    const user = userEvent.setup();
    localStorage.clear();
    let showConversation = () => {};
    authenticatedFetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/social/conversations') && (!init || !init.method)) {
        const sent = authenticatedFetchMock.mock.calls.some(([called]) =>
          String(called).endsWith('/conversations/direct')
        );
        if (sent) await new Promise<void>((resolve) => (showConversation = resolve));
        return jsonResponse({
          success: true,
          data: {
            leagueId: 'league-1',
            seasonId: 'season-1',
            latestSequence: 0,
            conversations: sent
              ? [
                  {
                    kind: 'dm',
                    id: 'conv-new-1',
                    otherCoach: {
                      memberId: 'member-3',
                      userId: 'user-3',
                      displayName: 'Demons Coach',
                      teamName: 'Melbourne Demons FC',
                    },
                    isFormerMember: false,
                    lastMessage: null,
                    unread: 0,
                    latestSequence: 1,
                    latestActivityAt: null,
                  },
                ]
              : [],
          },
        });
      }
      if (url.endsWith('/conversations/direct/open') && init?.method === 'POST') {
        return jsonResponse({ success: true, data: { conversationId: null } });
      }
      if (url.endsWith('/conversations/direct') && init?.method === 'POST') {
        return jsonResponse(
          {
            success: true,
            data: {
              conversationId: 'conv-new-1',
              message: {
                id: 'msg-new-1',
                leagueId: 'league-1',
                seasonId: 'season-1',
                type: 'member',
                content: 'Hey mate, trade talk?',
                author: {
                  userId: 'user-1',
                  displayName: 'Me',
                  teamName: 'My Team',
                },
                createdAt: '2026-04-10T11:00:00.000Z',
                moderationStatus: 'active',
                isOwn: true,
              },
            },
          },
          201
        );
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(<DirectMessagesPanel {...baseProps} seasonId="season-1" />);

    expect(await screen.findByText('No direct messages yet')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'New message' }));
    await user.click(screen.getByRole('button', { name: /Melbourne Demons FC/i }));

    const input = await screen.findByRole('textbox', { name: 'Message Melbourne Demons FC' });
    await user.type(input, 'Hey mate, trade talk?');
    await user.click(screen.getByRole('button', { name: 'Send' }));

    expect(await screen.findByText('Hey mate, trade talk?')).toBeInTheDocument();
    expect(authenticatedFetchMock).toHaveBeenCalledWith(
      '/api/leagues/league-1/social/conversations/direct',
      expect.objectContaining({ method: 'POST' }),
      'user-1'
    );

    // A second message started before the list has the new conversation is not wiped by it.
    await user.type(input, 'And another thing');
    expect(JSON.stringify(localStorage)).toContain('And another thing');
    showConversation();
    expect(await screen.findByText('Demons Coach')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Message Melbourne Demons FC' })).toHaveValue(
      'And another thing'
    );
  });

  it('opens a thread with the coach a team page asked for', async () => {
    const onCoachRequested = vi.fn();
    authenticatedFetchMock.mockImplementation(async (url: string) =>
      url.endsWith('/direct/open')
        ? jsonResponse({ success: true, data: { conversationId: null } })
        : jsonResponse({
            success: true,
            data: {
              leagueId: 'league-1',
              seasonId: 'season-1',
              latestSequence: 0,
              conversations: [],
            },
          })
    );
    render(
      <DirectMessagesPanel
        {...baseProps}
        requestedCoach={{ memberId: 'member-2', teamName: 'Geelong Cats FC' }}
        onCoachRequested={onCoachRequested}
      />
    );

    expect(await screen.findByText('Start a private conversation')).toBeInTheDocument();
    expect(onCoachRequested).toHaveBeenCalled();
    const open = authenticatedFetchMock.mock.calls.find(([url]) =>
      String(url).endsWith('/direct/open')
    );
    expect(JSON.parse(String((open?.[1] as RequestInit).body))).toEqual({ memberId: 'member-2' });
  });

  it('leaves the open thread when another coach is asked for, and shows why it failed', async () => {
    const coach = (memberId: string, teamName: string) => ({ memberId, teamName });
    authenticatedFetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (!url.endsWith('/direct/open')) {
        return jsonResponse({
          success: true,
          data: {
            leagueId: 'league-1',
            seasonId: 'season-1',
            latestSequence: 0,
            conversations: [],
          },
        });
      }
      return String(init?.body).includes('member-3')
        ? jsonResponse({ success: false, error: 'This coach cannot be messaged.' }, 403)
        : jsonResponse({ success: true, data: { conversationId: null } });
    });
    const { rerender } = render(
      <DirectMessagesPanel {...baseProps} requestedCoach={coach('member-2', 'Geelong Cats FC')} />
    );
    expect(await screen.findByText('Start a private conversation')).toBeInTheDocument();

    rerender(
      <DirectMessagesPanel
        {...baseProps}
        requestedCoach={coach('member-3', 'Melbourne Demons FC')}
      />
    );
    expect(await screen.findByText('This coach cannot be messaged.')).toBeInTheDocument();
    expect(screen.queryByText('Start a private conversation')).not.toBeInTheDocument();
  });

  it('shows a read-only banner for former-member DMs and hides the composer', async () => {
    const user = userEvent.setup();
    authenticatedFetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/social/conversations') && (!init || !init.method)) {
        return jsonResponse({
          success: true,
          data: {
            leagueId: 'league-1',
            seasonId: 'season-1',
            latestSequence: 1,
            conversations: [
              {
                kind: 'dm',
                id: 'conv-former',
                otherCoach: {
                  userId: 'user-9',
                  displayName: 'Former member',
                  teamName: 'Old Squad',
                },
                isFormerMember: true,
                lastMessage: null,
                unread: 0,
                latestSequence: 1,
                latestActivityAt: null,
              },
            ],
          },
        });
      }
      if (url.endsWith('/conversations/conv-former/messages')) {
        return jsonResponse({ success: true, data: { items: [], nextCursor: null } });
      }
      if (url.endsWith('/conversations/conv-former/read')) {
        return jsonResponse({
          success: true,
          data: { conversationId: 'conv-former', sequence: 1 },
        });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(<DirectMessagesPanel {...baseProps} />);

    expect(await screen.findByText('Former member')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Old Squad/i }));

    expect(
      await screen.findByText(/This coach has left the league\. Past messages remain readable/i)
    ).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('hides a conversation from the inbox', async () => {
    const user = userEvent.setup();
    authenticatedFetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/social/conversations') && (!init || !init.method)) {
        return jsonResponse({
          success: true,
          data: {
            leagueId: 'league-1',
            seasonId: 'season-1',
            latestSequence: 1,
            conversations: [
              {
                kind: 'dm',
                id: 'conv-hide-1',
                otherCoach: {
                  userId: 'user-2',
                  displayName: 'Alex Coach',
                  teamName: 'Geelong Cats FC',
                },
                isFormerMember: false,
                lastMessage: null,
                unread: 0,
                latestSequence: 1,
                latestActivityAt: null,
              },
            ],
          },
        });
      }
      if (url.endsWith('/conversations/conv-hide-1/hide') && init?.method === 'POST') {
        return jsonResponse({
          success: true,
          data: { conversationId: 'conv-hide-1', hidden: true },
        });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(<DirectMessagesPanel {...baseProps} />);

    expect(await screen.findByText('Geelong Cats FC')).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: 'Hide conversation with Geelong Cats FC' })
    );

    await waitFor(() => {
      expect(screen.queryByText('Geelong Cats FC')).not.toBeInTheDocument();
    });
  });
});
