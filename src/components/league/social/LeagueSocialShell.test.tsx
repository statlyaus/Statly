import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import type { SocialMessage, SocialPost } from '@/types/social';

import LeagueSocialShell from './LeagueSocialShell';
import { getSocialComposerDraftKey } from './socialComposerDraft';

const controller = {
  summary: {
    leagueId: 'league-1',
    seasonId: 'season-1',
    canManage: false,
    canPublish: true,
    standardsAccepted: true,
    mutedUntil: null,
    leagueConversationId: 'league-chat',
    unread: { chat: 2, conversations: 0, board: 3, activity: 4 },
    latestSequence: { chat: 4, board: 7, activity: 9 },
    categories: [],
  },
  messages: [],
  activity: [] as SocialMessage[],
  posts: [] as SocialPost[],
  threads: {},
  messagesCursor: null,
  activityCursor: null,
  postsCursor: null,
  loading: false,
  loadingEarlierMessages: false,
  loadingEarlierActivity: false,
  loadingMorePosts: false,
  sendingMessage: false,
  creatingPost: false,
  error: null,
  earlierMessagesError: null,
  earlierActivityError: null,
  morePostsError: null,
  submitError: null,
  retry: vi.fn(),
  loadEarlierMessages: vi.fn(),
  loadEarlierActivity: vi.fn(),
  loadMorePosts: vi.fn(),
  sendMessage: vi.fn(),
  createPost: vi.fn(),
  loadReplies: vi.fn(),
  createReply: vi.fn(),
  editMessage: vi.fn(),
  deleteMessage: vi.fn(),
  moderateContent: vi.fn(),
  reportContent: vi.fn(),
  blockCoach: vi.fn(),
  markRead: vi.fn().mockResolvedValue(undefined),
  postSort: 'latestActivity' as const,
  setPostSort: vi.fn(),
};

vi.mock('./useLeagueSocial', () => ({
  useLeagueSocial: () => controller,
}));

const { authenticatedFetch } = vi.hoisted(() => ({ authenticatedFetch: vi.fn() }));
vi.mock('@/lib/authenticatedFetch', () => ({ authenticatedFetch }));

const theirMessage = {
  id: 'message-1',
  leagueId: 'league-1',
  seasonId: 'season-1',
  type: 'member',
  content: 'Rude',
  author: {
    userId: 'user-2',
    memberId: 'member-2',
    displayName: 'Alex Coach',
    teamName: 'Magpies',
  },
  createdAt: '2026-04-10T10:00:00.000Z',
  moderationStatus: 'active',
  isOwn: false,
};

describe('LeagueSocialShell', () => {
  it('shows only the view it is given, with no tab bar', () => {
    const { rerender } = render(<LeagueSocialShell leagueId="league-1" currentUserId="user-1" />);

    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Message league chat' })).toBeInTheDocument();
    expect(screen.getByText(/^No discussions yet/)).not.toBeVisible();

    rerender(<LeagueSocialShell leagueId="league-1" currentUserId="user-1" view="board" />);
    expect(screen.getByText(/^No discussions yet/)).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Message league chat' })).toBeNull();

    rerender(<LeagueSocialShell leagueId="league-1" currentUserId="user-1" view="activity" />);
    expect(screen.getByText(/^No league activity yet/)).toBeInTheDocument();
  });

  it.each([
    ['chat', 'Load earlier messages', 'Chat page failed.'],
    ['board', 'Load more discussions', 'Posts page failed.'],
    ['activity', 'Load earlier activity', 'Activity page failed.'],
  ] as const)('shows only the %s paging error on that view', (view, button, message) => {
    const before = { ...controller };
    Object.assign(controller, {
      messagesCursor: 'older',
      activityCursor: 'older',
      postsCursor: 'older',
      earlierMessagesError: 'Chat page failed.',
      morePostsError: 'Posts page failed.',
      earlierActivityError: 'Activity page failed.',
    });
    render(<LeagueSocialShell leagueId="league-1" currentUserId="user-1" view={view} />);
    Object.assign(controller, before);

    expect(screen.getByRole('button', { name: button })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(message);
  });

  it('shows the title and preferences on a page, and neither in the pop-up', () => {
    const { rerender } = render(
      <LeagueSocialShell leagueId="league-1" currentUserId="user-1" title="Footy chat" />
    );
    expect(screen.getByRole('heading', { name: 'Footy chat' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Social notification preferences' })
    ).toBeInTheDocument();

    rerender(
      <LeagueSocialShell
        leagueId="league-1"
        currentUserId="user-1"
        title="Footy chat"
        showHeader={false}
      />
    );
    expect(screen.queryByRole('heading', { name: 'Footy chat' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Social notification preferences' })
    ).not.toBeInTheDocument();
  });

  it('links commissioners, and nobody else, to the reports', () => {
    const { rerender } = render(<LeagueSocialShell leagueId="league-1" currentUserId="user-1" />);
    expect(screen.queryByRole('link', { name: 'Reports' })).not.toBeInTheDocument();

    controller.summary.canManage = true;
    try {
      rerender(<LeagueSocialShell leagueId="league-1" currentUserId="user-1" title="Again" />);
      expect(screen.getByRole('link', { name: 'Reports' })).toHaveAttribute(
        'href',
        '/leagues/league-1/social/reports'
      );
    } finally {
      controller.summary.canManage = false;
    }
  });

  it('blocks the coach behind a message, then says so and where to undo it', async () => {
    const user = userEvent.setup();
    controller.blockCoach.mockResolvedValue(undefined);
    controller.messages = [theirMessage] as never;
    try {
      render(<LeagueSocialShell leagueId="league-1" currentUserId="user-1" />);
      await user.click(screen.getByRole('button', { name: /^Message options/ }));
      await user.click(screen.getByRole('button', { name: 'Block Magpies' }));
      await user.click(screen.getByRole('button', { name: 'Block coach' }));

      const notice = await screen.findByText(/^Magpies is blocked\./);
      expect(controller.blockCoach).toHaveBeenCalledWith('member-2');
      await waitFor(() => expect(notice).toHaveFocus());
      expect(screen.getByRole('link', { name: 'your account page' })).toHaveAttribute(
        'href',
        '/account#blocked-coaches'
      );
    } finally {
      controller.messages = [];
    }
  });

  it('lets a commissioner confirm the removal of a chat message', async () => {
    const user = userEvent.setup();
    controller.summary.canManage = true;
    controller.moderateContent.mockResolvedValue(undefined);
    controller.messages = [theirMessage] as never;
    try {
      render(<LeagueSocialShell leagueId="league-1" currentUserId="user-1" />);
      await user.click(screen.getByRole('button', { name: /^Message options/ }));
      await user.click(screen.getByRole('button', { name: 'Remove message' }));
      await user.type(screen.getByLabelText('Moderation reason'), 'Rude');
      await user.click(screen.getAllByRole('button', { name: 'Remove message' }).at(-1)!);
      await waitFor(() =>
        expect(controller.moderateContent).toHaveBeenCalledWith('message', 'message-1', 'Rude')
      );
    } finally {
      controller.summary.canManage = false;
      controller.messages = [];
    }
  });

  it('does not mark league chat read while the coach is in direct messages', async () => {
    authenticatedFetch.mockResolvedValue(
      new Response(
        JSON.stringify({ success: true, data: { conversations: [], latestSequence: 0 } })
      )
    );
    render(<LeagueSocialShell leagueId="league-1" currentUserId="user-1" />);
    await waitFor(() => expect(controller.markRead).toHaveBeenCalledWith('chat'));
    controller.markRead.mockClear();
    await userEvent.click(screen.getByRole('button', { name: /^Direct messages/ }));
    expect(controller.markRead).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: /^League chat/ }));
    await waitFor(() => expect(controller.markRead).toHaveBeenCalledWith('chat'));
  });

  it('marks only latest visible content read and waits while the shell is minimized', async () => {
    controller.markRead.mockClear();
    const { rerender } = render(
      <LeagueSocialShell leagueId="league-1" currentUserId="user-1" view="board" visible={false} />
    );

    await waitFor(() => expect(screen.getByText(/^No discussions yet/)).toBeInTheDocument());
    expect(controller.markRead).not.toHaveBeenCalled();

    rerender(<LeagueSocialShell leagueId="league-1" currentUserId="user-1" view="board" visible />);
    await waitFor(() => expect(controller.markRead).toHaveBeenCalledWith('board'));
    expect(controller.markRead).not.toHaveBeenCalledWith('chat');
    expect(controller.markRead).not.toHaveBeenCalledWith('activity');
  });

  it('does not mark the whole board read while viewing one discussion thread', async () => {
    const post: SocialPost = {
      id: 'post-1',
      leagueId: 'league-1',
      seasonId: 'season-1',
      category: { id: 'category-1', key: 'general', name: 'General', position: 1 },
      author: {
        userId: 'user-2',
        displayName: 'Other Member',
        teamName: 'Other Team',
      },
      title: 'One discussion',
      body: 'This is not the whole board.',
      isPinned: false,
      isLocked: false,
      isAnnouncement: false,
      replyCount: 1,
      latestActivityAt: '2026-07-19T10:00:00.000Z',
      createdAt: '2026-07-19T09:00:00.000Z',
      updatedAt: '2026-07-19T10:00:00.000Z',
      moderationStatus: 'active',
      isOwn: false,
    };
    controller.posts = [post];
    controller.threads = {
      'post-1': { items: [], nextCursor: null, loading: false, error: null },
    };
    controller.markRead.mockClear();

    render(
      <LeagueSocialShell leagueId="league-1" currentUserId="user-1" view="board" postId="post-1" />
    );

    expect(await screen.findByRole('heading', { name: 'One discussion' })).toBeInTheDocument();
    await waitFor(() => expect(controller.loadReplies).toHaveBeenCalledWith('post-1'));
    expect(controller.markRead).not.toHaveBeenCalledWith('board');

    controller.posts = [];
    controller.threads = {};
  });

  it('opens the same linked post again after the reader went back and the address dropped it', async () => {
    controller.posts = [
      {
        id: 'post-1',
        leagueId: 'league-1',
        seasonId: 'season-1',
        category: { id: 'category-1', key: 'general', name: 'General', position: 1 },
        author: null,
        title: 'Linked discussion',
        body: 'From the bell.',
        isPinned: false,
        isLocked: false,
        isAnnouncement: false,
        replyCount: 0,
        latestActivityAt: '2026-07-19T10:00:00.000Z',
        createdAt: '2026-07-19T09:00:00.000Z',
        updatedAt: '2026-07-19T10:00:00.000Z',
        moderationStatus: 'active',
        isOwn: false,
      },
    ];
    controller.threads = { 'post-1': { items: [], nextCursor: null, loading: false, error: null } };
    const onPostChange = vi.fn();
    const shell = (postId?: string) => (
      <LeagueSocialShell
        leagueId="league-1"
        currentUserId="user-1"
        view="board"
        postId={postId}
        onPostChange={onPostChange}
      />
    );
    const { rerender } = render(shell('post-1'));
    await waitFor(() =>
      expect(screen.getByRole('heading', { name: 'Linked discussion' })).toHaveFocus()
    );

    await userEvent.click(await screen.findByRole('button', { name: 'Back to discussions' }));
    expect(onPostChange).toHaveBeenCalledExactlyOnceWith(null);
    rerender(shell());
    expect(screen.queryByRole('button', { name: 'Back to discussions' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Open discussion/ })).toHaveFocus();

    rerender(shell('post-1'));
    expect(await screen.findByRole('button', { name: 'Back to discussions' })).toBeInTheDocument();

    // The browser's own Back button only changes the address.
    rerender(shell());
    expect(screen.queryByRole('button', { name: 'Back to discussions' })).not.toBeInTheDocument();

    controller.posts = [];
    controller.threads = {};
  });

  it('deletes a direct message in its own thread, never through league chat', async () => {
    const user = userEvent.setup();
    const message: SocialMessage = {
      id: 'dm-message-1',
      leagueId: 'league-1',
      seasonId: 'season-1',
      type: 'member',
      content: 'Private offer',
      author: { userId: 'user-1', displayName: 'Me', teamName: 'My Team' },
      createdAt: '2026-07-19T10:00:00.000Z',
      moderationStatus: 'active',
      isOwn: true,
    };
    const conversations = [
      {
        kind: 'dm',
        id: 'dm-1',
        otherCoach: { userId: 'user-2', displayName: 'Alex', teamName: 'Cats' },
        isFormerMember: false,
        lastMessage: null,
        unread: 0,
        latestSequence: 1,
        latestActivityAt: null,
      },
    ];
    authenticatedFetch.mockImplementation(async (url: string, init?: RequestInit) => {
      const data =
        init?.method === 'DELETE'
          ? { ...message, content: 'Message removed', moderationStatus: 'removed' }
          : url.endsWith('/conversations')
            ? { latestSequence: 1, conversations }
            : { items: [message], nextCursor: null };
      return new Response(JSON.stringify({ success: true, data }), { status: 200 });
    });

    render(<LeagueSocialShell leagueId="league-1" currentUserId="user-1" />);
    await user.click(screen.getByRole('button', { name: 'Direct messages' }));
    await user.click(await screen.findByRole('button', { name: /^Cats/ }));
    await screen.findByText('Private offer');
    await user.click(screen.getByRole('button', { name: 'Message options for your message' }));
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await user.click(screen.getByRole('button', { name: 'Delete' }));

    expect(await screen.findByText('Message removed')).toBeInTheDocument();
    expect(controller.deleteMessage).not.toHaveBeenCalled();
  });

  it('says why a linked discussion cannot be shown, above the board', async () => {
    controller.threads = {
      'post-old': { items: [], nextCursor: null, loading: false, error: 'Discussion not found' },
    };

    render(
      <LeagueSocialShell
        leagueId="league-1"
        currentUserId="user-1"
        view="board"
        postId="post-old"
      />
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('Discussion not found');
    expect(screen.getByText(/^No discussions yet/)).toBeInTheDocument();

    controller.threads = {};
  });

  it('hands an Activity item to the Discuss handler', async () => {
    const user = userEvent.setup();
    const activity: SocialMessage = {
      id: 'activity-1',
      leagueId: 'league-1',
      seasonId: 'season-1',
      type: 'system',
      content: 'Player drafted',
      author: null,
      createdAt: '2026-07-19T10:00:00.000Z',
      moderationStatus: 'active',
      isOwn: false,
    };
    const onDiscussActivity = vi.fn();
    controller.activity = [activity];

    render(
      <LeagueSocialShell
        leagueId="league-1"
        currentUserId="user-1"
        view="activity"
        onDiscussActivity={onDiscussActivity}
      />
    );
    await user.click(screen.getByRole('button', { name: 'Discuss' }));

    expect(onDiscussActivity).toHaveBeenCalledWith(activity);

    controller.activity = [];
  });

  it('removes fixed minimum heights in compact mode', () => {
    render(
      <LeagueSocialShell leagueId="league-1" currentUserId="user-1" compact showHeader={false} />
    );

    const shell = screen.getByLabelText('League social');
    expect(shell).toHaveClass('min-h-0');
    expect(shell).not.toHaveClass('min-h-[36rem]');
    const chatScroller = screen
      .getByRole('textbox', { name: 'Message league chat' })
      .closest('section')
      ?.querySelector('.overflow-y-auto');
    expect(chatScroller).toHaveClass('min-h-0');
    expect(chatScroller).not.toHaveClass('min-h-64');
  });

  it('persists the shared composer under its Draft Room surface and accessible label', async () => {
    const user = userEvent.setup();
    const draftScope = {
      userId: 'draft-user',
      leagueId: 'draft-league',
      leagueSeasonId: 'season-1',
      surface: { type: 'draft-chat' as const, draftId: 'draft-42' },
    };
    const leagueScope = {
      ...draftScope,
      surface: { type: 'league-chat' as const },
    };
    render(
      <LeagueSocialShell
        leagueId="draft-league"
        currentUserId="draft-user"
        composerLabel="Message the members of Draft League"
        composerSurface={draftScope.surface}
      />
    );

    await user.type(
      screen.getByRole('textbox', { name: 'Message the members of Draft League' }),
      'Draft-room thought'
    );

    await waitFor(() =>
      expect(localStorage.getItem(getSocialComposerDraftKey(draftScope))).toContain(
        'Draft-room thought'
      )
    );
    expect(localStorage.getItem(getSocialComposerDraftKey(leagueScope))).toBeNull();
  });
});
