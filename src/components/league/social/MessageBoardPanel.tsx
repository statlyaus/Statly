'use client';

import { Lock, Megaphone, MessageSquare, Pin } from 'lucide-react';
import {
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';

import { EmptyState } from '@/components/ui/EmptyState';
import {
  alertStyles,
  buttonStyles,
  fieldStyles,
  focusInset,
  focusOutline,
} from '@/components/ui/controlStyles';
import { formatLeagueTime } from '@/lib/leagueTime';
import { cn } from '@/lib/utils';
import type { CreateSocialPostInput, SocialBoardCategory, SocialPost } from '@/types/social';

import SocialAuthor from './SocialAuthor';
import type { SocialMemberPermissions } from './LeagueChatPanel';
import {
  EMPTY_POST_DRAFT,
  getSocialComposerDraftKey,
  readNewPostDraft,
  writeNewPostDraft,
  type NewPostDraft,
  type SocialComposerDraftScope,
} from './socialComposerDraft';
import type { SocialPostSort } from './useLeagueSocial';

export interface MessageBoardStatus {
  loading: boolean;
  loadingMore: boolean;
  creating: boolean;
  hasMore: boolean;
  error?: string | null;
  /** Why the last "Load more discussions" failed. */
  loadMoreError?: string | null;
  /** Why the post a link or notice points at could not be shown. */
  linkedPostError?: string | null;
  submitError?: string | null;
}

export interface MessageBoardActions {
  onRetry: () => Promise<void> | void;
  onLoadMore: () => Promise<void> | void;
  onSelectPost: (post: SocialPost) => void;
  onCreatePost: (input: Omit<CreateSocialPostInput, 'idempotencyKey'>) => Promise<SocialPost>;
  onSortChange: (sort: SocialPostSort) => void;
  onLatestVisibleChange?: (visible: boolean) => void;
}

export interface MessageBoardPanelProps {
  posts: SocialPost[];
  categories: SocialBoardCategory[];
  sort: SocialPostSort;
  status: MessageBoardStatus;
  permissions: SocialMemberPermissions;
  actions: MessageBoardActions;
  /** Where a post that has not been published is kept. */
  draftScope?: SocialComposerDraftScope;
  /** The discussion the reader has just come back from. */
  returnToPostId?: string | null;
  visible?: boolean;
  compact?: boolean;
}

export default function MessageBoardPanel({
  posts,
  categories,
  sort,
  status,
  permissions,
  actions,
  draftScope,
  returnToPostId,
  visible = true,
  compact = false,
}: MessageBoardPanelProps): React.JSX.Element {
  const {
    loading,
    loadingMore,
    creating,
    hasMore,
    error,
    loadMoreError,
    linkedPostError,
    submitError,
  } = status;
  const { canPublish, canManage, mutedUntil } = permissions;
  const { onRetry, onLoadMore, onSelectPost, onCreatePost, onSortChange, onLatestVisibleChange } =
    actions;
  const titleId = useId();
  const bodyId = useId();
  const categoryId = useId();
  const [showForm, setShowForm] = useState(false);
  const [draft, setDraft] = useState(EMPTY_POST_DRAFT);
  const { title, body, isAnnouncement } = draft;
  const draftKey = draftScope ? getSocialComposerDraftKey(draftScope) : null;
  const defaultCategoryId =
    categories.find((category) => category.key === 'general')?.id ?? categories[0]?.id ?? '';
  // Categories belong to a season, so one picked in an old season gives way to the default.
  const selectedCategoryId = categories.some((category) => category.id === draft.categoryId)
    ? draft.categoryId
    : defaultCategoryId;
  const scrollRef = useRef<HTMLDivElement>(null);
  const newPostRef = useRef<HTMLButtonElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const returnToPostRef = useRef<HTMLButtonElement>(null);
  // Where focus goes once the form has opened or closed.
  const focusAfterToggleRef = useRef<'title' | 'new-post' | null>(null);
  const muted = Boolean(mutedUntil && new Date(mutedUntil).getTime() > Date.now());
  const sortedPosts = [...posts].sort((left, right) => {
    if (left.isPinned !== right.isPinned) return left.isPinned ? -1 : 1;
    const leftDate = sort === 'createdAt' ? left.createdAt : left.latestActivityAt;
    const rightDate = sort === 'createdAt' ? right.createdAt : right.latestActivityAt;
    return new Date(rightDate).getTime() - new Date(leftDate).getTime();
  });
  const canSubmit =
    !creating &&
    canPublish &&
    !muted &&
    title.trim().length > 0 &&
    body.trim().length > 0 &&
    Boolean(selectedCategoryId);

  useEffect(() => {
    if (draftKey) setDraft(readNewPostDraft(window.localStorage, draftKey));
  }, [draftKey]);

  // The list has just replaced the discussion that was open, which took the focus with it.
  const focusOnReturn = useEffectEvent(() => {
    if (returnToPostId) (returnToPostRef.current ?? newPostRef.current)?.focus();
  });
  useEffect(() => focusOnReturn(), []);

  function changeDraft(change: Partial<NewPostDraft>): void {
    const next = { ...draft, ...change };
    setDraft(next);
    if (draftKey) writeNewPostDraft(window.localStorage, draftKey, next);
  }

  useEffect(() => {
    const target = focusAfterToggleRef.current;
    focusAfterToggleRef.current = null;
    if (target === 'title') titleInputRef.current?.focus();
    if (target === 'new-post') newPostRef.current?.focus();
  }, [showForm]);

  function openForm(): void {
    if (showForm) {
      titleInputRef.current?.focus();
      return;
    }
    focusAfterToggleRef.current = 'title';
    setShowForm(true);
  }

  function closeForm(): void {
    focusAfterToggleRef.current = 'new-post';
    setShowForm(false);
  }

  const latestPostId = sortedPosts[0]?.id;

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!visible || !element) {
      onLatestVisibleChange?.(false);
      return;
    }
    onLatestVisibleChange?.(element.scrollTop <= 72);
  }, [latestPostId, onLatestVisibleChange, visible]);

  async function handleCreate(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!canSubmit) return;
    try {
      await onCreatePost({
        categoryId: selectedCategoryId,
        title: title.trim(),
        body: body.trim(),
        ...(canManage && isAnnouncement ? { isAnnouncement: true } : {}),
      });
      changeDraft(EMPTY_POST_DRAFT);
      closeForm();
    } catch {
      // The controller supplies submitError while preserving the member's draft.
    }
  }

  return (
    <section
      aria-labelledby="message-board-heading"
      className={`flex min-h-0 flex-1 flex-col overflow-hidden ${
        compact ? 'bg-muted text-foreground' : ' border border-border bg-muted text-foreground'
      }`}
    >
      <header
        className={`flex flex-wrap items-center justify-between gap-3 border-b border-border bg-card ${
          compact ? 'px-3 py-2.5' : 'px-4 py-3'
        }`}
      >
        <div>
          <h2 id="message-board-heading" className="heading-card text-foreground">
            {compact ? 'Discussions' : 'Message board'}
          </h2>
          {!compact ? (
            <p className="text-xs text-muted-foreground">
              Announcements and persistent league discussions
            </p>
          ) : null}
        </div>
        <button
          ref={newPostRef}
          type="button"
          onClick={openForm}
          disabled={!canPublish || muted}
          className={buttonStyles({ variant: 'primary', size: compact ? 'sm' : 'md' })}
        >
          {!showForm && (title.trim() || body.trim()) ? 'Finish your post' : 'New post'}
        </button>
      </header>

      {muted ? (
        <p
          role="status"
          className={alertStyles({
            tone: 'deadline',
            className: 'border-b border-border px-4 py-3 text-sm',
          })}
        >
          Posting is unavailable until{' '}
          <time dateTime={mutedUntil ?? undefined}>
            {mutedUntil ? formatLeagueTime(mutedUntil, undefined) : 'the mute ends'}
          </time>
          .
        </p>
      ) : null}

      {linkedPostError ? (
        <p
          role="alert"
          className={alertStyles({
            tone: 'error',
            className: 'px-4 py-3 text-sm font-medium text-destructive-text',
          })}
        >
          {linkedPostError}
        </p>
      ) : null}

      {showForm ? (
        <form
          id="create-social-post"
          onSubmit={(event) => void handleCreate(event)}
          className="space-y-4 border-b border-border bg-accent p-4"
        >
          <div className={compact ? 'grid gap-4' : 'grid gap-4 sm:grid-cols-[minmax(0,1fr)_14rem]'}>
            <div>
              <label htmlFor={titleId} className="text-sm font-medium text-foreground">
                Post title
              </label>
              <input
                ref={titleInputRef}
                id={titleId}
                value={title}
                onChange={(event) => changeDraft({ title: event.target.value })}
                maxLength={150}
                required
                className={cn(fieldStyles(), 'mt-1 block')}
                placeholder="What should the league discuss?"
              />
              <p className="mt-1 text-xs text-muted-foreground">{title.length} / 150</p>
            </div>
            <div>
              <label htmlFor={categoryId} className="text-sm font-medium text-foreground">
                Category
              </label>
              <select
                id={categoryId}
                value={selectedCategoryId}
                onChange={(event) => changeDraft({ categoryId: event.target.value })}
                required
                className={cn(fieldStyles(), 'mt-1 block')}
              >
                {categories.length === 0 ? <option value="">Choose category</option> : null}
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label htmlFor={bodyId} className="text-sm font-medium text-foreground">
              Post body
            </label>
            <textarea
              id={bodyId}
              value={body}
              onChange={(event) => changeDraft({ body: event.target.value })}
              maxLength={10000}
              rows={compact ? 5 : 7}
              required
              className={cn(fieldStyles({ size: 'area' }), 'mt-1 block resize-y')}
              placeholder="Add the details league members will need…"
            />
            <p className="mt-1 text-xs text-muted-foreground">
              {body.length.toLocaleString('en-AU')} / 10,000
            </p>
          </div>
          {canManage ? (
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium text-foreground">
              <input
                type="checkbox"
                checked={isAnnouncement}
                onChange={(event) => changeDraft({ isAnnouncement: event.target.checked })}
                className={`size-4 border-border accent-product-ring ${focusOutline}`}
              />
              Publish as an official announcement
            </label>
          ) : null}
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={!canSubmit}
              className={buttonStyles({ variant: 'primary' })}
            >
              {creating ? 'Publishing…' : 'Publish post'}
            </button>
            <button type="button" onClick={closeForm} className={buttonStyles()}>
              Cancel
            </button>
            {submitError ? (
              <p role="alert" className="text-sm font-medium text-destructive-text">
                {submitError}
              </p>
            ) : null}
          </div>
        </form>
      ) : null}

      <div
        ref={scrollRef}
        className={`min-h-0 flex-1 overflow-y-auto ${compact ? 'p-3' : 'p-4'}`}
        onScroll={(event) => onLatestVisibleChange?.(event.currentTarget.scrollTop <= 72)}
      >
        <div className="mb-3 flex justify-end">
          <label className="flex min-h-10 items-center gap-2 text-sm font-medium text-foreground">
            {compact ? 'Sort' : 'Sort discussions'}
            <select
              value={sort}
              onChange={(event) => onSortChange(event.target.value as SocialPostSort)}
              className={cn(fieldStyles({ size: 'sm' }), 'w-auto')}
            >
              <option value="latestActivity">Latest activity</option>
              <option value="createdAt">Creation date</option>
            </select>
          </label>
        </div>
        {loading && posts.length === 0 ? (
          <p role="status" className="py-10 text-center text-sm text-muted-foreground">
            Loading message board…
          </p>
        ) : error && posts.length === 0 ? (
          <div
            className={alertStyles({
              tone: 'error',
              className: 'mx-auto max-w-sm p-4 text-center',
            })}
          >
            <p role="alert" className="text-sm font-medium text-destructive-text">
              {error}
            </p>
            <button
              type="button"
              onClick={() => void onRetry()}
              className={buttonStyles({ size: 'sm', className: 'mt-3' })}
            >
              Retry
            </button>
          </div>
        ) : posts.length === 0 ? (
          compact ? (
            <div className="py-10 text-center">
              <p className="text-sm font-semibold text-foreground">No discussions yet</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Create the first post for your league.
              </p>
            </div>
          ) : (
            <EmptyState message="No discussions yet. Create the first post for your league." />
          )
        ) : (
          <ol
            className={compact ? 'divide-y divide-border' : 'space-y-3'}
            aria-label="League message board posts"
          >
            {sortedPosts.map((post) => (
              <li key={post.id}>
                <button
                  ref={post.id === returnToPostId ? returnToPostRef : undefined}
                  type="button"
                  onClick={() => onSelectPost(post)}
                  className={`block w-full border-l-4 text-left transition-colors hover:bg-secondary active:bg-accent ${focusInset} ${
                    compact
                      ? `px-2 py-3 ${
                          post.isAnnouncement
                            ? 'border-l-primary bg-card'
                            : 'border-l-transparent bg-card'
                        }`
                      : ` border p-4 ${
                          post.isAnnouncement
                            ? 'border-border border-l-primary bg-card'
                            : 'border-border border-l-transparent bg-card'
                        }`
                  }`}
                  aria-label={`Open discussion: ${post.title}`}
                  aria-describedby={`post-${post.id}-tags post-${post.id}-meta`}
                >
                  <span id={`post-${post.id}-tags`} className="flex flex-wrap items-center gap-2">
                    {post.isAnnouncement ? (
                      <span className="inline-flex items-center gap-1 bg-product-accent px-2.5 py-1 text-xs font-semibold text-product-accent-foreground">
                        <Megaphone className="size-3.5" aria-hidden="true" />
                        Announcement
                      </span>
                    ) : null}
                    {post.isPinned ? (
                      <span className="inline-flex items-center gap-1 border border-product-ring bg-secondary px-2.5 py-1 text-xs font-semibold text-secondary-foreground">
                        <Pin className="size-3.5" aria-hidden="true" />
                        Pinned
                      </span>
                    ) : null}
                    {post.isLocked ? (
                      <span className="inline-flex items-center gap-1 border border-border bg-accent px-2.5 py-1 text-xs font-semibold text-muted-foreground">
                        <Lock className="size-3.5" aria-hidden="true" />
                        Locked
                      </span>
                    ) : null}
                    <span className="border border-border bg-accent px-2.5 py-1 text-xs font-medium text-muted-foreground">
                      {post.category.name}
                    </span>
                  </span>
                  <span className="mt-3 block text-base font-semibold text-foreground">
                    {post.title}
                  </span>
                  <span className="mt-3 block">
                    <SocialAuthor
                      author={post.author}
                      timestamp={post.createdAt}
                      editedAt={post.editedAt}
                      compact
                    />
                  </span>
                  <span
                    id={`post-${post.id}-meta`}
                    className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"
                  >
                    <span className="inline-flex items-center gap-1">
                      <MessageSquare className="size-3.5" aria-hidden="true" />
                      {post.replyCount} {post.replyCount === 1 ? 'reply' : 'replies'}
                    </span>
                    <span>
                      Latest activity{' '}
                      <time dateTime={post.latestActivityAt}>
                        {formatLeagueTime(post.latestActivityAt, undefined)}
                      </time>
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        )}
        {hasMore ? (
          <div className="mt-4 flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={() => void onLoadMore()}
              disabled={loadingMore}
              className={buttonStyles()}
            >
              {loadingMore ? 'Loading…' : 'Load more discussions'}
            </button>
            {loadMoreError ? (
              <p role="alert" className="text-sm text-destructive-text">
                {loadMoreError}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}
