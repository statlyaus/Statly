import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { SocialBoardCategory, SocialPost } from '@/types/social';

import MessageBoardPanel from './MessageBoardPanel';

const category: SocialBoardCategory = {
  id: 'category-1',
  key: 'general',
  name: 'General',
  position: 1,
};

const announcement: SocialPost = {
  id: 'post-1',
  leagueId: 'league-1',
  seasonId: 'season-1',
  category,
  author: {
    userId: 'commissioner-1',
    displayName: 'Commissioner',
    teamName: 'League Office',
  },
  title: 'Official league update',
  body: 'Important details for every manager.',
  isPinned: true,
  isLocked: true,
  isAnnouncement: true,
  replyCount: 2,
  latestActivityAt: '2026-07-20T10:00:00.000Z',
  createdAt: '2026-07-20T09:00:00.000Z',
  updatedAt: '2026-07-20T10:00:00.000Z',
  moderationStatus: 'active',
  isOwn: false,
};

function renderBoard(overrides: Partial<React.ComponentProps<typeof MessageBoardPanel>> = {}) {
  return render(
    <MessageBoardPanel
      posts={[announcement]}
      categories={[category]}
      sort="latestActivity"
      status={{
        loading: false,
        loadingMore: false,
        creating: false,
        hasMore: false,
      }}
      permissions={{ canPublish: true, canManage: true }}
      actions={{
        onRetry: vi.fn(),
        onLoadMore: vi.fn(),
        onSelectPost: vi.fn(),
        onCreatePost: vi.fn(),
        onSortChange: vi.fn(),
      }}
      {...overrides}
    />
  );
}

describe('MessageBoardPanel draft', () => {
  it('keeps an unfinished post through a reload, and forgets it once it is posted', async () => {
    window.localStorage.clear();
    const trades: SocialBoardCategory = {
      ...category,
      id: 'category-2',
      key: 'trades',
      name: 'Trades',
    };
    const onCreatePost = vi.fn().mockResolvedValue(announcement);
    const props: Partial<React.ComponentProps<typeof MessageBoardPanel>> = {
      categories: [category, trades],
      draftScope: {
        userId: 'user-1',
        leagueId: 'league-1',
        leagueSeasonId: 'season-1',
        surface: { type: 'new-post' },
      },
      actions: {
        onRetry: vi.fn(),
        onLoadMore: vi.fn(),
        onSelectPost: vi.fn(),
        onCreatePost,
        onSortChange: vi.fn(),
      },
    };
    const first = renderBoard(props);
    fireEvent.click(screen.getByRole('button', { name: 'New post' }));
    fireEvent.change(screen.getByLabelText('Post title'), { target: { value: 'Draft night' } });
    fireEvent.change(screen.getByLabelText('Post body'), { target: { value: 'Who is hosting?' } });
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'category-2' } });
    first.unmount();

    const second = renderBoard(props);
    fireEvent.click(screen.getByRole('button', { name: 'Finish your post' }));
    expect(screen.getByLabelText('Post title')).toHaveValue('Draft night');
    expect(screen.getByLabelText('Post body')).toHaveValue('Who is hosting?');
    expect(screen.getByLabelText('Category')).toHaveValue('category-2');

    fireEvent.submit(screen.getByLabelText('Post title').closest('form')!);
    expect(await screen.findByRole('button', { name: 'New post' })).toBeInTheDocument();
    expect(onCreatePost).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Draft night', categoryId: 'category-2' })
    );
    second.unmount();

    renderBoard(props);
    expect(screen.getByRole('button', { name: 'New post' })).toBeInTheDocument();
  });
});

describe('MessageBoardPanel colour hierarchy', () => {
  it('says why more discussions did not load while others are on screen', () => {
    renderBoard({
      status: {
        loading: false,
        loadingMore: false,
        creating: false,
        hasMore: true,
        loadMoreError: 'You are offline.',
      },
    });
    expect(screen.getByRole('alert')).toHaveTextContent('You are offline.');
    expect(screen.getByRole('button', { name: 'Load more discussions' })).toBeEnabled();
  });

  it('distinguishes announcements, pinned posts, and locked posts with labels and semantic tokens', () => {
    renderBoard();

    expect(screen.getByRole('button', { name: /open discussion/i })).toHaveClass(
      'border-l-primary',
      'bg-card'
    );
    expect(screen.getByText('Announcement')).toHaveClass(
      'bg-product-accent',
      'text-product-accent-foreground'
    );
    expect(screen.getByText('Pinned')).toHaveClass('bg-secondary');
    expect(screen.getByText('Locked')).toHaveClass('bg-accent');
  });

  it('gives unavailable publishing an explicit disabled colour state', () => {
    renderBoard({ permissions: { canPublish: false, canManage: true } });

    expect(screen.getByRole('button', { name: 'New post' })).toHaveClass(
      'disabled:bg-transparent',
      'disabled:text-muted-foreground'
    );
  });

  it('defaults the new post category to the general category without an empty placeholder', () => {
    renderBoard({
      categories: [
        { id: 'cat-trades', key: 'trades', name: 'Trades', position: 1 },
        { id: 'cat-general', key: 'general', name: 'General', position: 2 },
      ],
    });

    fireEvent.click(screen.getByRole('button', { name: 'New post' }));

    const categorySelect = screen.getByLabelText('Category') as HTMLSelectElement;
    expect(categorySelect.value).toBe('cat-general');
    expect(Array.from(categorySelect.options).map((option) => option.value)).toEqual([
      'cat-trades',
      'cat-general',
    ]);
  });
});

describe('MessageBoardPanel new post focus', () => {
  it('opens the form at the title, and returns focus to New post on cancel and after posting', async () => {
    const onCreatePost = vi.fn().mockResolvedValue(announcement);
    renderBoard({
      actions: {
        onRetry: vi.fn(),
        onLoadMore: vi.fn(),
        onSelectPost: vi.fn(),
        onCreatePost,
        onSortChange: vi.fn(),
      },
    });
    const newPost = screen.getByRole('button', { name: 'New post' });
    expect(newPost).not.toHaveAttribute('aria-expanded');

    fireEvent.click(newPost);
    expect(screen.getByLabelText('Post title')).toHaveFocus();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByLabelText('Post title')).not.toBeInTheDocument();
    expect(newPost).toHaveFocus();

    fireEvent.click(newPost);
    fireEvent.change(screen.getByLabelText('Post title'), { target: { value: 'Trade deadline' } });
    fireEvent.change(screen.getByLabelText('Post body'), { target: { value: 'It is Friday.' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Publish post' }));
    });

    expect(onCreatePost).toHaveBeenCalledOnce();
    expect(screen.queryByLabelText('Post title')).not.toBeInTheDocument();
    expect(newPost).toHaveFocus();
  });
});

describe('MessageBoardPanel categories', () => {
  it('posts in the new season’s category once the league has changed season', () => {
    const onCreatePost = vi.fn().mockResolvedValue(undefined);
    const props: React.ComponentProps<typeof MessageBoardPanel> = {
      posts: [],
      categories: [category],
      sort: 'latestActivity',
      status: { loading: false, loadingMore: false, creating: false, hasMore: false },
      permissions: { canPublish: true, canManage: false },
      actions: {
        onRetry: vi.fn(),
        onLoadMore: vi.fn(),
        onSelectPost: vi.fn(),
        onCreatePost,
        onSortChange: vi.fn(),
      },
    };
    const { rerender } = render(<MessageBoardPanel {...props} />);
    fireEvent.click(screen.getAllByRole('button', { name: /new post/i })[0]);
    fireEvent.change(screen.getByLabelText('Post title'), { target: { value: 'Draft night' } });
    const body = screen.getByLabelText('Post body');
    fireEvent.change(body, { target: { value: 'Who is hosting?' } });

    rerender(<MessageBoardPanel {...props} categories={[{ ...category, id: 'category-2' }]} />);
    fireEvent.submit(body.closest('form')!);

    expect(onCreatePost).toHaveBeenCalledWith({
      categoryId: 'category-2',
      title: 'Draft night',
      body: 'Who is hosting?',
    });
  });
});
