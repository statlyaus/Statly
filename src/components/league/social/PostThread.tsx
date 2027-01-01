'use client';

import { ArrowLeft, Link as LinkIcon, Lock, Megaphone, MessageSquare, Pin } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { alertStyles, buttonStyles, focusOutline } from '@/components/ui/controlStyles';
import { formatLeagueTime } from '@/lib/leagueTime';
import type {
  SocialAuthor as SocialMemberAuthor,
  SocialPost,
  SocialReply,
  SocialReportReason,
} from '@/types/social';

import type { SocialMemberPermissions } from './LeagueChatPanel';
import OwnThreadContent from './OwnThreadContent';
import SafeSocialText from './SafeSocialText';
import SocialAuthor from './SocialAuthor';
import SocialBlockButton from './SocialBlockButton';
import SocialComposer from './SocialComposer';
import type { SocialComposerDraftScope } from './socialComposerDraft';
import SocialReportButton from './SocialReportButton';
import SocialRemoveButton from './SocialRemoveButton';

export interface PostThreadStatus {
  loading: boolean;
  hasMore: boolean;
  error?: string | null;
  submitError?: string | null;
}

export interface PostThreadActions {
  onDismissSubmitError?: () => void;
  onBack: () => void;
  onRetry: () => Promise<void> | void;
  onLoadMore: () => Promise<void> | void;
  onReply: (body: string, idempotencyKey: string) => Promise<void>;
  onUpdatePost: (input: { isPinned?: boolean; isLocked?: boolean }) => Promise<void>;
  /** Both are for the coach who wrote it; the server refuses anyone else. */
  onEditPost: (input: { title: string; body: string }) => Promise<void>;
  onDeletePost: () => Promise<void>;
  onEditReply: (replyId: string, body: string) => Promise<void>;
  onDeleteReply: (replyId: string) => Promise<void>;
  onRemovePost: (reason: string) => Promise<void>;
  onRemoveReply: (replyId: string, reason: string) => Promise<void>;
  onReport: (
    contentType: 'post' | 'reply',
    contentId: string,
    reason: SocialReportReason,
    details?: string
  ) => Promise<void>;
  /** Blocks the coach who wrote the post or reply. */
  onBlock: (author: SocialMemberAuthor) => Promise<void>;
}

export interface PostThreadProps {
  post: SocialPost;
  replies: SocialReply[];
  status: PostThreadStatus;
  permissions: SocialMemberPermissions;
  actions: PostThreadActions;
  compact?: boolean;
  /** Where a reply that has not been sent is kept. */
  draftScope?: SocialComposerDraftScope;
}

export default function PostThread({
  post,
  replies,
  status,
  permissions,
  actions,
  compact = false,
  draftScope,
}: PostThreadProps): React.JSX.Element {
  const { loading, hasMore, error, submitError } = status;
  const { mutedUntil, canManage, canPublish } = permissions;
  const {
    onDismissSubmitError,
    onBack,
    onRetry,
    onLoadMore,
    onReply,
    onUpdatePost,
    onEditPost,
    onDeletePost,
    onEditReply,
    onDeleteReply,
    onRemovePost,
    onRemoveReply,
    onReport,
    onBlock,
  } = actions;
  const [replying, setReplying] = useState(false);
  const [moderating, setModerating] = useState(false);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const muted = Boolean(mutedUntil && new Date(mutedUntil).getTime() > Date.now());

  const canEditOwn = canPublish && !muted;

  // The row that was pressed left the screen with the list.
  useEffect(() => headingRef.current?.focus(), []);

  async function handleReply(body: string, idempotencyKey: string): Promise<void> {
    setReplying(true);
    try {
      await onReply(body, idempotencyKey);
    } finally {
      setReplying(false);
    }
  }

  async function handleModeration(action: () => Promise<void>): Promise<void> {
    setModerating(true);
    try {
      await action();
    } finally {
      setModerating(false);
    }
  }

  async function handleUpdate(input: { isPinned?: boolean; isLocked?: boolean }): Promise<void> {
    setUpdateError(null);
    try {
      await handleModeration(() => onUpdatePost(input));
    } catch (error) {
      setUpdateError(error instanceof Error ? error.message : 'Could not update the discussion.');
    }
  }

  return (
    <section
      aria-labelledby="social-thread-heading"
      className={`flex min-h-0 flex-1 flex-col overflow-hidden ${
        compact ? 'bg-muted text-foreground' : ' border border-border bg-muted text-foreground'
      }`}
    >
      <header className="flex items-center justify-between gap-3 border-b border-border bg-card px-4 py-3">
        <button
          type="button"
          onClick={onBack}
          className={`inline-flex min-h-10 items-center gap-2 rounded-cut px-2 text-sm font-semibold text-foreground transition-colors hover:bg-secondary active:bg-accent ${focusOutline}`}
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Back to discussions
        </button>
        <Link
          href={`/leagues/${encodeURIComponent(post.leagueId)}/social/posts/${encodeURIComponent(post.id)}`}
          className={`inline-flex min-h-10 items-center gap-2 rounded-cut px-2 text-sm font-semibold text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground active:bg-accent ${focusOutline}`}
        >
          <LinkIcon className="size-4" aria-hidden="true" />
          Open discussion page
        </Link>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <article
          className={`border-b border-l-4 border-border ${compact ? 'p-3' : 'p-4 sm:p-5'} ${
            post.isAnnouncement ? 'border-l-primary bg-card' : 'border-l-transparent bg-card'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2">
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
          </div>
          {canManage ? (
            <div
              className="mt-3 flex flex-wrap items-center gap-2"
              aria-label="Commissioner discussion controls"
            >
              <button
                type="button"
                disabled={moderating}
                onClick={() => void handleUpdate({ isPinned: !post.isPinned })}
                className={buttonStyles({ size: 'sm' })}
              >
                {post.isPinned ? 'Unpin' : 'Pin'} discussion
              </button>
              <button
                type="button"
                disabled={moderating}
                onClick={() => void handleUpdate({ isLocked: !post.isLocked })}
                className={buttonStyles({ size: 'sm' })}
              >
                {post.isLocked ? 'Unlock' : 'Lock'} discussion
              </button>
              {!post.deletedAt && !post.isOwn ? (
                <SocialRemoveButton
                  label="discussion"
                  onRemove={(reason) => handleModeration(() => onRemovePost(reason))}
                />
              ) : null}
              {updateError ? (
                <p role="alert" className="text-sm text-destructive-text">
                  {updateError}
                </p>
              ) : null}
            </div>
          ) : null}
          <h2
            id="social-thread-heading"
            ref={headingRef}
            tabIndex={-1}
            className="heading-section mt-3 text-foreground break-words outline-none"
          >
            {post.title}
          </h2>
          <div className="mt-3">
            <SocialAuthor
              author={post.author}
              timestamp={post.createdAt}
              editedAt={post.editedAt}
            />
          </div>
          {post.moderationStatus === 'removed' || post.deletedAt ? (
            <p className="mt-4 text-sm italic text-muted-foreground">Post removed</p>
          ) : post.isOwn ? (
            <OwnThreadContent
              noun="post"
              title={post.title}
              body={post.body}
              maxLength={10000}
              canEdit={canEditOwn}
              onEdit={(body, title) => onEditPost({ title, body })}
              onDelete={onDeletePost}
            >
              <SafeSocialText value={post.body} className="mt-4" />
            </OwnThreadContent>
          ) : (
            <SafeSocialText value={post.body} className="mt-4" />
          )}
          {!post.isOwn && !post.deletedAt ? (
            <div className="mt-3 flex justify-end">
              <SocialReportButton
                label="post"
                onReport={(reason, details) => onReport('post', post.id, reason, details)}
              />
              <SocialBlockButton coach={post.author} onBlock={onBlock} />
            </div>
          ) : null}
        </article>

        <div className={compact ? 'p-3' : 'p-4 sm:p-5'}>
          <h3 className="inline-flex items-center gap-2 text-sm font-semibold text-foreground">
            <MessageSquare className="size-4" aria-hidden="true" />
            {post.replyCount} {post.replyCount === 1 ? 'reply' : 'replies'}
          </h3>

          {loading && replies.length === 0 ? (
            <p role="status" className="py-8 text-center text-sm text-muted-foreground">
              Loading replies…
            </p>
          ) : error && replies.length === 0 ? (
            <div className={alertStyles({ tone: 'error', className: 'mt-4 p-4 text-center' })}>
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
          ) : replies.length === 0 ? (
            <p className="mt-4 border border-dashed border-border bg-accent px-4 py-6 text-center text-sm text-muted-foreground">
              No replies yet.
            </p>
          ) : (
            <ol
              className={compact ? 'mt-3 divide-y divide-border' : 'mt-4 space-y-3'}
              aria-label="Discussion replies"
            >
              {replies.map((reply) => (
                <li key={reply.id}>
                  <article className={compact ? 'py-3' : ' border border-border bg-card p-3'}>
                    <SocialAuthor
                      author={reply.author}
                      timestamp={reply.createdAt}
                      editedAt={reply.editedAt}
                      compact
                    />
                    {reply.moderationStatus === 'removed' || reply.deletedAt ? (
                      <p className="mt-2 text-sm italic text-muted-foreground">Reply removed</p>
                    ) : reply.isOwn ? (
                      <OwnThreadContent
                        noun="reply"
                        body={reply.body}
                        maxLength={10000}
                        canEdit={canEditOwn}
                        onEdit={(body) => onEditReply(reply.id, body)}
                        onDelete={() => onDeleteReply(reply.id)}
                      >
                        <SafeSocialText value={reply.body} className="mt-2" />
                      </OwnThreadContent>
                    ) : (
                      <>
                        <SafeSocialText value={reply.body} className="mt-2" />
                        <div className="mt-2 flex justify-end">
                          <SocialReportButton
                            label="reply"
                            onReport={(reason, details) =>
                              onReport('reply', reply.id, reason, details)
                            }
                          />
                          <SocialBlockButton coach={reply.author} onBlock={onBlock} />
                        </div>
                        {canManage ? (
                          <div className="mt-2 flex justify-end">
                            <SocialRemoveButton
                              label="reply"
                              onRemove={(reason) => onRemoveReply(reply.id, reason)}
                            />
                          </div>
                        ) : null}
                      </>
                    )}
                  </article>
                </li>
              ))}
            </ol>
          )}

          {hasMore ? (
            <div className="mt-4 flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={() => void onLoadMore()}
                disabled={loading}
                className={buttonStyles()}
              >
                {loading ? 'Loading…' : 'Load more replies'}
              </button>
              {error && replies.length > 0 ? (
                <p role="alert" className="text-sm text-destructive-text">
                  {error}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      <footer className="border-t border-border bg-card p-3">
        {post.isLocked ? (
          <p className="flex items-center justify-center gap-2 py-2 text-sm font-medium text-muted-foreground">
            <Lock className="size-4" aria-hidden="true" />
            This discussion is locked and cannot receive replies.
          </p>
        ) : !canPublish && !muted ? (
          <p role="status" className="py-2 text-center text-sm font-medium text-muted-foreground">
            Accept the community standards above before replying.
          </p>
        ) : muted ? (
          <p role="status" className="py-2 text-center text-sm font-medium text-muted-foreground">
            You can read this discussion, but cannot reply until{' '}
            <time dateTime={mutedUntil ?? undefined}>
              {mutedUntil ? formatLeagueTime(mutedUntil, undefined) : 'the mute ends'}
            </time>
            .
          </p>
        ) : (
          <SocialComposer
            label={`Reply to ${post.title}`}
            placeholder="Write a reply…"
            submitLabel="Reply"
            maxLength={10000}
            pending={replying}
            error={submitError}
            onDismissError={onDismissSubmitError}
            compact={compact}
            draftScope={draftScope}
            onSubmit={handleReply}
          />
        )}
      </footer>
    </section>
  );
}
