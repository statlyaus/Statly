import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { SocialPost, SocialReply } from '@/types/social';

import PostThread, {
  type PostThreadActions,
  type PostThreadProps,
  type PostThreadStatus,
} from './PostThread';

const author = { userId: 'user-2', displayName: 'Alex', teamName: 'Cats' };

const post: SocialPost = {
  id: 'post-1',
  leagueId: 'league-1',
  seasonId: 'season-1',
  category: { id: 'category-1', key: 'general', name: 'General', position: 1 },
  author,
  title: 'Draft night',
  body: 'Who is hosting?',
  isPinned: false,
  isLocked: false,
  isAnnouncement: false,
  replyCount: 1,
  latestActivityAt: '2026-07-20T10:00:00.000Z',
  createdAt: '2026-07-20T09:00:00.000Z',
  updatedAt: '2026-07-20T10:00:00.000Z',
  moderationStatus: 'active',
  isOwn: true,
};

const reply: SocialReply = {
  id: 'reply-1',
  postId: post.id,
  leagueId: 'league-1',
  seasonId: 'season-1',
  author,
  body: 'Me again.',
  createdAt: '2026-07-20T10:00:00.000Z',
  updatedAt: '2026-07-20T10:00:00.000Z',
  moderationStatus: 'active',
  isOwn: true,
};

function renderThread(
  actions: Partial<PostThreadActions> = {},
  status: Partial<PostThreadStatus> = {},
  overrides: Partial<PostThreadProps> = {}
) {
  render(
    <PostThread
      post={post}
      replies={[reply]}
      status={{ loading: false, hasMore: false, ...status }}
      permissions={{ canPublish: true, canManage: true }}
      actions={{
        onBack: vi.fn(),
        onRetry: vi.fn(),
        onLoadMore: vi.fn(),
        onReply: vi.fn(),
        onUpdatePost: vi.fn(),
        onEditPost: vi.fn(),
        onDeletePost: vi.fn(),
        onEditReply: vi.fn(),
        onDeleteReply: vi.fn(),
        onRemovePost: vi.fn(),
        onRemoveReply: vi.fn(),
        onReport: vi.fn(),
        onBlock: vi.fn(),
        ...actions,
      }}
      {...overrides}
    />
  );
}

describe('PostThread', () => {
  it.each(['Pin', 'Lock'])('says why %s failed, and clears it on the next try', async (action) => {
    const onUpdatePost = vi
      .fn()
      .mockRejectedValueOnce(new Error('Only the commissioner can do that.'))
      .mockResolvedValueOnce(undefined);
    renderThread({ onUpdatePost });
    const button = screen.getByRole('button', { name: `${action} discussion` });

    fireEvent.click(button);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Only the commissioner can do that.'
    );
    expect(button).toBeEnabled();

    fireEvent.click(button);
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    expect(onUpdatePost).toHaveBeenCalledTimes(2);
  });

  it('says why more replies did not load while others are on screen', () => {
    renderThread({}, { hasMore: true, error: 'You are offline.' });

    expect(screen.getByText('Me again.')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('You are offline.');
    expect(screen.getByRole('button', { name: 'Load more replies' })).toBeEnabled();
  });

  const asMember = { permissions: { canPublish: true, canManage: false } };

  it('edits the coach’s own post, title and body together', async () => {
    const onEditPost = vi.fn().mockResolvedValue(undefined);
    renderThread({ onEditPost }, {}, asMember);

    fireEvent.click(screen.getByRole('button', { name: 'Edit your post' }));
    const body = screen.getByRole('textbox', { name: 'Edit your post' });
    expect(body).toHaveValue('Who is hosting?');
    fireEvent.change(screen.getByRole('textbox', { name: 'Post title' }), {
      target: { value: ' Draft day ' },
    });
    // A post is written with line breaks, so Enter does not save it.
    fireEvent.keyDown(body, { key: 'Enter' });
    expect(onEditPost).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() =>
      expect(onEditPost).toHaveBeenCalledWith({ title: 'Draft day', body: 'Who is hosting?' })
    );
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Edit your post' })).toHaveFocus()
    );
  });

  it('keeps the edit open and says why when it is refused', async () => {
    const onEditReply = vi.fn().mockRejectedValue(new Error('You can only edit your own replies'));
    renderThread({ onEditReply }, {}, asMember);

    fireEvent.click(screen.getByRole('button', { name: 'Edit your reply' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Edit your reply' }), {
      target: { value: 'Not me.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You can only edit your own replies'
    );
    expect(onEditReply).toHaveBeenCalledWith('reply-1', 'Not me.');
    expect(screen.getByRole('textbox', { name: 'Edit your reply' })).toHaveValue('Not me.');
  });

  it.each([
    ['post', 'onDeletePost', []],
    ['reply', 'onDeleteReply', ['reply-1']],
  ] as const)(
    'deletes the coach’s own %s only after a confirmation',
    async (noun, action, args) => {
      const onDelete = vi.fn().mockResolvedValue(undefined);
      renderThread({ [action]: onDelete }, {}, asMember);

      fireEvent.click(screen.getByRole('button', { name: `Delete your ${noun}` }));
      const confirm = screen.getByRole('group', { name: `Delete your ${noun}` });
      expect(onDelete).not.toHaveBeenCalled();
      fireEvent.click(within(confirm).getByRole('button', { name: 'Delete' }));
      await waitFor(() => expect(onDelete).toHaveBeenCalledWith(...args));
    }
  );

  it('offers neither on another coach’s words', () => {
    renderThread(
      {},
      {},
      { ...asMember, post: { ...post, isOwn: false }, replies: [{ ...reply, isOwn: false }] }
    );
    expect(screen.queryByRole('button', { name: /^(Edit|Delete) your/ })).not.toBeInTheDocument();
  });

  it('lets a muted coach delete but not edit, and a locked post still be corrected', () => {
    renderThread(
      {},
      {},
      { permissions: { ...asMember.permissions, mutedUntil: '2999-01-01T00:00:00.000Z' } }
    );
    expect(screen.queryByRole('button', { name: /^Edit your/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete your post' })).toBeInTheDocument();
    cleanup();

    renderThread({}, {}, { ...asMember, post: { ...post, isLocked: true } });
    expect(screen.getByRole('button', { name: 'Edit your post' })).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });
});
