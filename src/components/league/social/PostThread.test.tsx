import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { SocialPost, SocialReply } from '@/types/social';

import PostThread, { type PostThreadActions, type PostThreadStatus } from './PostThread';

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
  status: Partial<PostThreadStatus> = {}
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
        onRemovePost: vi.fn(),
        onRemoveReply: vi.fn(),
        onReport: vi.fn(),
        onBlock: vi.fn(),
        ...actions,
      }}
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
});
