'use client';

import { Settings } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useId, useRef, useState } from 'react';

import {
  alertStyles,
  buttonStyles,
  focusInset,
  focusOutline,
  textLinkStyles,
} from '@/components/ui/controlStyles';
import { TabText } from '@/components/navigation/TabText';
import { cn } from '@/lib/utils';
import type {
  SocialAuthor,
  SocialChannel,
  SocialDiscussionContext,
  SocialMessage,
  SocialPost,
} from '@/types/social';

import ActivityPanel from './ActivityPanel';
import DirectMessagesPanel from './DirectMessagesPanel';
import LeagueChatPanel from './LeagueChatPanel';
import MessageBoardPanel from './MessageBoardPanel';
import PostThread from './PostThread';
import SocialPreferencesPanel from './SocialPreferencesPanel';
import type { SocialComposerSurface } from './socialComposerDraft';
import type { DraftDirectRecipient } from './useDirectMessages';
import { useLeagueSocial } from './useLeagueSocial';

export type LeagueSocialView = SocialChannel;

/** The direct messages list, where a conversation's id would be. */
export const DM_INBOX = 'inbox';

export interface LeagueSocialShellProps {
  leagueId: string;
  currentUserId?: string;
  /** The one view this screen shows: league chat, the message board (Posts) or Activity. */
  view?: LeagueSocialView;
  /** The open discussion, when the page keeps it in its address. */
  postId?: string;
  /** Puts the open discussion in the address, or takes it out when the reader goes back to the list. */
  onPostChange?: (postId: string | null) => void;
  /** `DM_INBOX` or the open conversation, when the page keeps it in its address. */
  dm?: string;
  onDmChange?: (dm: string | null) => void;
  /** A coach to open a direct message with, and what to call once it has been asked for. */
  requestedCoach?: DraftDirectRecipient | null;
  onCoachRequested?: () => void;
  /** A league chat message to find, show and mark. */
  messageId?: string;
  className?: string;
  title?: string;
  showHeader?: boolean;
  compact?: boolean;
  visible?: boolean;
  composerLabel?: string;
  composerSurface?: SocialComposerSurface;
  composerContext?: SocialDiscussionContext | null;
  onClearComposerContext?: () => void;
  onDiscussActivity?: (activity: SocialMessage) => void;
}

const VIEW_DESCRIPTIONS: Record<LeagueSocialView, string> = {
  chat: 'Talk with every coach in the league.',
  board: 'Longer discussions and commissioner announcements.',
  activity: 'Waivers, trades and other league moves.',
};

/**
 * On a phone the shell runs edge to edge and fills the room between the site header (6.875rem: the
 * 44px product bar, the 4rem bar and their borders) and the league's tab bar, so the message box is
 * always on screen. Chat and Activity scroll inside it, which is how they open at the newest item and
 * keep the reader's place; Posts grow past it and scroll with the page.
 */
const PHONE_FRAME = 'max-md:border-x-0 max-md:border-y-0';
const PHONE_TIMELINE_HEIGHT = 'max-md:h-[calc(100dvh-6.875rem-var(--bottom-edge))]';
const PHONE_PAGE_HEIGHT = 'max-md:min-h-[calc(100dvh-6.875rem-var(--bottom-edge))]';

/** League chat or Direct messages: text tabs with the current one bold and underlined. */
function channelTabStyles(current: boolean): string {
  return cn(
    'inline-flex min-h-11 items-center justify-center gap-1.5 border-b-[3px] px-1 font-display text-sm transition-colors',
    focusInset,
    current
      ? 'border-product-ring font-bold text-foreground'
      : 'border-transparent font-semibold text-muted-foreground hover:border-border hover:text-foreground'
  );
}

export default function LeagueSocialShell({
  leagueId,
  currentUserId,
  view = 'chat',
  postId,
  onPostChange,
  dm,
  onDmChange,
  requestedCoach,
  onCoachRequested,
  messageId,
  className = '',
  title = 'League social',
  showHeader = true,
  compact = false,
  visible = true,
  composerLabel = 'Message league chat',
  composerSurface = { type: 'league-chat' },
  composerContext,
  onClearComposerContext,
  onDiscussActivity,
}: LeagueSocialShellProps): React.JSX.Element {
  const controller = useLeagueSocial(leagueId, currentUserId);
  const followedPostRef = useRef<string | null>(null);
  const activeView = view;
  const [popUpChatMode, setPopUpChatMode] = useState<'league' | 'dm'>('league');
  const chatMode = onDmChange ? (dm ? 'dm' : 'league') : popUpChatMode;
  useEffect(() => {
    if (requestedCoach) setPopUpChatMode('dm');
  }, [requestedCoach]);
  const [selectedPostId, setSelectedPostId] = useState<string | null>(postId ?? null);
  const [lastPostId, setLastPostId] = useState<string | null>(null);
  const [threadOpen, setThreadOpen] = useState(false);
  const [showPreferences, setShowPreferences] = useState(false);
  const preferencesId = useId();
  const [acceptingStandards, setAcceptingStandards] = useState(false);
  const [blocked, setBlocked] = useState<{ count: number; name: string | null }>({
    count: 0,
    name: null,
  });
  const blockedNoticeRef = useRef<HTMLParagraphElement>(null);
  const [standardsError, setStandardsError] = useState<string | null>(null);
  const [documentVisible, setDocumentVisible] = useState(
    () => typeof document === 'undefined' || document.visibilityState === 'visible'
  );
  const [latestVisible, setLatestVisible] = useState<Record<SocialChannel, boolean>>({
    chat: false,
    board: false,
    activity: false,
  });
  // The panel needs the member's saved preferences, so it opens only once they have loaded.
  const preferencesOpen = showPreferences && controller.summary !== null;
  const standardsPending = Boolean(controller.summary && !controller.summary.standardsAccepted);
  const isTimeline = activeView !== 'board';
  const preferencesTakeOver = preferencesOpen && !compact && isTimeline;
  const selectedPost = controller.posts.find((post) => post.id === selectedPostId) ?? null;
  // Whose unsent messages this browser keeps, and for which season of the league.
  const unsentIn =
    currentUserId && controller.summary
      ? { userId: currentUserId, leagueId, leagueSeasonId: controller.summary.seasonId }
      : undefined;
  const selectedThread = selectedPostId ? controller.threads[selectedPostId] : undefined;

  useEffect(() => {
    const handleVisibilityChange = () => {
      setDocumentVisible(document.visibilityState === 'visible');
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, []);

  useEffect(() => {
    if (!visible || !documentVisible || controller.loading || !latestVisible[activeView]) return;
    // Reading direct messages is not reading league chat.
    if (activeView === 'chat' && chatMode === 'dm') return;
    void controller.markRead(activeView);
  }, [activeView, chatMode, controller, documentVisible, latestVisible, visible]);

  const handleLatestVisibleChange = useCallback((channel: SocialChannel, isVisible: boolean) => {
    setLatestVisible((current) =>
      current[channel] === isVisible ? current : { ...current, [channel]: isVisible }
    );
  }, []);

  const { loadReplies } = controller;
  useEffect(() => {
    const linkedPostId = postId ?? null;
    if (followedPostRef.current === linkedPostId) return;
    followedPostRef.current = linkedPostId;
    setSelectedPostId(linkedPostId);
    if (!linkedPostId) return;
    // Opening one discussion is not reading the whole board.
    handleLatestVisibleChange('board', false);
    setLastPostId(linkedPostId);
    void loadReplies(linkedPostId);
  }, [handleLatestVisibleChange, loadReplies, postId]);

  function handleSelectPost(post: SocialPost): void {
    handleLatestVisibleChange('board', false);
    if (onPostChange) {
      onPostChange(post.id);
      return;
    }
    setSelectedPostId(post.id);
    setLastPostId(post.id);
    void controller.loadReplies(post.id);
  }

  function showChatMode(mode: 'league' | 'dm'): void {
    if (mode === chatMode) return;
    if (onDmChange) onDmChange(mode === 'dm' ? DM_INBOX : null);
    else setPopUpChatMode(mode);
  }

  async function blockCoach(coach: SocialAuthor): Promise<void> {
    if (!coach.memberId) return;
    await controller.blockCoach(coach.memberId);
    if (dm && dm !== DM_INBOX) onDmChange?.(DM_INBOX);
    setBlocked(({ count }) => ({
      count: count + 1,
      name: coach.teamName || coach.displayName,
    }));
  }

  // The button that was pressed left the screen with the message it sat on.
  useEffect(() => {
    if (blocked.count > 0) blockedNoticeRef.current?.focus();
  }, [blocked.count]);

  const settingsButton = (
    <button
      type="button"
      onClick={() => setShowPreferences((preferencesVisible) => !preferencesVisible)}
      aria-expanded={preferencesOpen}
      aria-controls={preferencesOpen ? preferencesId : undefined}
      className={cn(
        'inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-cut text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground active:bg-accent',
        focusOutline
      )}
    >
      <Settings className="size-4" aria-hidden="true" />
      <span className="sr-only">Social notification preferences</span>
    </button>
  );

  return (
    <section
      className={cn(
        'flex min-w-0 flex-col overflow-hidden border border-border bg-card text-foreground',
        compact
          ? 'min-h-0'
          : [
              'min-h-[36rem]',
              PHONE_FRAME,
              isTimeline
                ? // Short phones scroll past the standards notice until it is accepted.
                  [
                    PHONE_TIMELINE_HEIGHT,
                    standardsPending ? 'max-md:min-h-[36rem]' : 'max-md:min-h-80',
                  ]
                : PHONE_PAGE_HEIGHT,
            ],
        className
      )}
      aria-label={title}
    >
      <div
        className={cn(
          compact
            ? 'bg-card'
            : 'border-b border-border bg-card px-3 pt-3 max-md:shrink-0 max-md:pt-1',
          // The panel is taller than a phone, so it scrolls in place of the messages.
          preferencesTakeOver &&
            'max-md:min-h-0 max-md:flex-1 max-md:shrink max-md:overflow-y-auto max-md:pb-3'
        )}
      >
        {showHeader ? (
          <div className="flex items-start justify-between gap-3 px-1 pb-3 max-md:items-center max-md:pb-1">
            <div className="min-w-0">
              <h1 className="heading-card break-words text-foreground md:heading-page">{title}</h1>
              <p className="mt-1 text-sm text-muted-foreground max-md:hidden">
                {VIEW_DESCRIPTIONS[activeView]}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {controller.summary?.canManage ? (
                <Link
                  href={`/leagues/${encodeURIComponent(leagueId)}/social/reports`}
                  className={`${textLinkStyles} inline-flex min-h-11 items-center text-sm`}
                >
                  Reports
                </Link>
              ) : null}
              {settingsButton}
            </div>
          </div>
        ) : null}
        {preferencesOpen && controller.summary ? (
          <div id={preferencesId} className={compact ? 'px-3 pt-3' : undefined}>
            <SocialPreferencesPanel
              preferences={controller.summary.preferences}
              onSave={async (preferences) => {
                await controller.updatePreferences(preferences);
              }}
              onClose={() => setShowPreferences(false)}
            />
          </div>
        ) : null}
        {standardsPending ? (
          <div
            className={alertStyles({
              tone: 'info',
              className: cn('p-3', compact ? 'm-3' : 'mb-3'),
            })}
          >
            <p className="text-sm font-semibold text-foreground">Community standards</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Keep league discussion respectful, safe, and relevant. You can read league social
              content now, but must accept these standards before posting.
            </p>
            <button
              type="button"
              disabled={acceptingStandards}
              onClick={async () => {
                setAcceptingStandards(true);
                setStandardsError(null);
                try {
                  await controller.acceptStandards();
                } catch (error) {
                  setStandardsError(
                    error instanceof Error ? error.message : 'Could not record your acceptance.'
                  );
                } finally {
                  setAcceptingStandards(false);
                }
              }}
              className={buttonStyles({ variant: 'primary', className: 'mt-3' })}
            >
              {acceptingStandards ? 'Saving…' : 'I accept the community standards'}
            </button>
            {standardsError ? (
              <p role="alert" className="mt-2 text-sm font-medium text-destructive-text">
                {standardsError}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>

      {blocked.name ? (
        <div className="flex items-start justify-between gap-3 border-b border-border bg-secondary px-4 py-2">
          <p
            ref={blockedNoticeRef}
            role="status"
            tabIndex={-1}
            className="min-w-0 break-words py-1 text-sm text-foreground outline-none"
          >
            {blocked.name} is blocked. You can unblock them on{' '}
            <Link href="/account#blocked-coaches" className={textLinkStyles}>
              your account page
            </Link>
            .
          </p>
          <button
            type="button"
            onClick={() => setBlocked(({ count }) => ({ count, name: null }))}
            className={buttonStyles({
              variant: 'ghost',
              size: 'sm',
              className: 'shrink-0',
            })}
          >
            Dismiss
          </button>
        </div>
      ) : null}

      <div
        hidden={activeView !== 'chat'}
        className={cn(
          activeView === 'chat' ? 'flex' : 'hidden',
          'min-h-0 flex-1 flex-col bg-card',
          preferencesTakeOver && 'max-md:hidden'
        )}
      >
        <div
          className={cn(
            'shrink-0 grid-cols-2 border-b border-border',
            !compact && 'md:gap-4 md:px-4',
            threadOpen ? 'hidden' : 'grid',
            !compact && 'md:flex'
          )}
          aria-label="Chat channels"
        >
          <button
            type="button"
            aria-pressed={chatMode === 'league'}
            onClick={() => showChatMode('league')}
            className={channelTabStyles(chatMode === 'league')}
          >
            <TabText text="League chat" />
            {(controller.summary?.unread.chat ?? 0) > 0 && chatMode !== 'league' ? (
              <span className="inline-flex min-h-5 min-w-5 items-center justify-center rounded-full bg-product-accent px-1.5 text-xs font-bold text-product-accent-foreground">
                {controller.summary?.unread.chat}
              </span>
            ) : null}
          </button>
          <button
            type="button"
            aria-pressed={chatMode === 'dm'}
            onClick={() => showChatMode('dm')}
            className={channelTabStyles(chatMode === 'dm')}
          >
            <TabText text="Direct messages" />
            {(controller.summary?.unread.conversations ?? 0) > 0 ? (
              <span className="inline-flex min-h-5 min-w-5 items-center justify-center rounded-full bg-product-accent px-1.5 text-xs font-bold text-product-accent-foreground">
                <span className="sr-only">
                  {controller.summary?.unread.conversations} unread direct messages
                </span>
                <span aria-hidden="true">{controller.summary?.unread.conversations}</span>
              </span>
            ) : null}
          </button>
        </div>

        {chatMode === 'dm' ? (
          <DirectMessagesPanel
            // A block closes the open thread and loads the list without that coach.
            key={blocked.count}
            leagueId={leagueId}
            seasonId={controller.summary?.seasonId}
            currentUserId={currentUserId}
            canPublish={controller.summary?.canPublish ?? false}
            canManage={controller.summary?.canManage ?? false}
            mutedUntil={controller.summary?.mutedUntil}
            viewerMemberId={controller.summary?.memberId}
            mentionableMembers={controller.summary?.mentionableMembers ?? []}
            onReportMessage={(messageId, reason, details) =>
              controller.reportContent('message', messageId, reason, details)
            }
            onReportCoach={(memberId, reason, details) =>
              controller.reportContent('member', memberId, reason, details)
            }
            onBlockCoach={blockCoach}
            conversationId={dm === DM_INBOX ? null : dm}
            onConversationChange={onDmChange && ((id) => onDmChange(id ?? DM_INBOX))}
            onThreadOpenChange={setThreadOpen}
            requestedCoach={requestedCoach}
            onCoachRequested={onCoachRequested}
            compact={compact}
            active={visible && activeView === 'chat' && chatMode === 'dm'}
          />
        ) : (
          <LeagueChatPanel
            messages={controller.messages}
            status={{
              hasEarlierMessages: Boolean(controller.messagesCursor),
              loading: controller.loading,
              loadingEarlier: controller.loadingEarlierMessages,
              sending: controller.sendingMessage,
              error: controller.error,
              earlierError: controller.earlierMessagesError,
              unread: controller.summary?.unread.chat,
            }}
            permissions={{
              canPublish: controller.summary?.canPublish ?? false,
              canManage: controller.summary?.canManage ?? false,
              mutedUntil: controller.summary?.mutedUntil,
            }}
            composer={{
              label: composerLabel,
              draftScope: unsentIn
                ? {
                    ...unsentIn,
                    surface: composerSurface,
                    ...(composerContext
                      ? {
                          discussion: {
                            type: composerContext.type,
                            id: composerContext.id,
                          },
                        }
                      : {}),
                  }
                : undefined,
              context: composerContext,
              onClearContext: onClearComposerContext,
              onDismissSubmitError: controller.clearSubmitError,
            }}
            actions={{
              onLatestVisibleChange: (isLatestVisible) =>
                handleLatestVisibleChange('chat', isLatestVisible),
              onRetry: controller.retry,
              onLoadEarlier: controller.loadEarlierMessages,
              onSend: controller.sendMessage,
              onReport: (messageId, reason, details) =>
                controller.reportContent('message', messageId, reason, details),
              onBlock: blockCoach,
              onRemove: (messageId, reason) =>
                controller.moderateContent('message', messageId, reason),
              onEdit: controller.editMessage,
              onDelete: controller.deleteMessage,
              onReact: controller.reactToMessage,
            }}
            linkedMessageId={messageId}
            viewerMemberId={controller.summary?.memberId}
            mentionableMembers={controller.summary?.mentionableMembers}
            visible={visible && activeView === 'chat' && chatMode === 'league'}
            compact={compact}
          />
        )}
      </div>

      <div
        hidden={activeView !== 'board'}
        className={`${activeView === 'board' ? 'flex' : 'hidden'} min-h-0 flex-1 bg-muted ${
          compact ? 'p-0' : 'p-3'
        }`}
      >
        {selectedPost ? (
          <PostThread
            key={selectedPost.id}
            post={selectedPost}
            draftScope={
              unsentIn && {
                ...unsentIn,
                surface: { type: 'post-reply', postId: selectedPost.id },
              }
            }
            replies={selectedThread?.items ?? []}
            status={{
              loading: selectedThread?.loading ?? true,
              hasMore: Boolean(selectedThread?.nextCursor),
              error: selectedThread?.error,
              submitError: controller.submitError,
            }}
            permissions={{
              mutedUntil: controller.summary?.mutedUntil,
              canManage: controller.summary?.canManage ?? false,
              canPublish: controller.summary?.canPublish ?? false,
            }}
            actions={{
              onDismissSubmitError: controller.clearSubmitError,
              onBack: () => {
                handleLatestVisibleChange('board', false);
                setSelectedPostId(null);
                onPostChange?.(null);
              },
              onRetry: () => controller.loadReplies(selectedPost.id),
              onLoadMore: () => controller.loadReplies(selectedPost.id, true),
              onReply: (body, idempotencyKey) =>
                controller.createReply(selectedPost.id, body, idempotencyKey),
              onUpdatePost: async (input) => {
                await controller.updatePost(selectedPost.id, input);
              },
              onEditPost: async (input) => {
                await controller.updatePost(selectedPost.id, input);
              },
              onDeletePost: async () => {
                await controller.deletePost(selectedPost.id);
              },
              onEditReply: controller.editReply,
              onDeleteReply: controller.deleteReply,
              onRemovePost: (reason) => controller.moderateContent('post', selectedPost.id, reason),
              onRemoveReply: (replyId, reason) =>
                controller.moderateContent('reply', replyId, reason),
              onReport: (contentType, contentId, reason, details) =>
                controller.reportContent(contentType, contentId, reason, details),
              onBlock: blockCoach,
            }}
            compact={compact}
          />
        ) : (
          <MessageBoardPanel
            posts={controller.posts}
            categories={controller.summary?.categories ?? []}
            sort={controller.postSort}
            status={{
              loading: controller.loading,
              loadingMore: controller.loadingMorePosts,
              creating: controller.creatingPost,
              hasMore: Boolean(controller.postsCursor),
              error: controller.error,
              loadMoreError: controller.morePostsError,
              // A linked post that could not be loaded leaves the board on screen.
              linkedPostError: selectedThread?.error,
              submitError: controller.submitError,
            }}
            permissions={{
              canPublish: controller.summary?.canPublish ?? false,
              canManage: controller.summary?.canManage ?? false,
              mutedUntil: controller.summary?.mutedUntil,
            }}
            actions={{
              onRetry: controller.retry,
              onLoadMore: controller.loadMorePosts,
              onSelectPost: handleSelectPost,
              onCreatePost: controller.createPost,
              onSortChange: controller.setPostSort,
              onLatestVisibleChange: (isLatestVisible) =>
                handleLatestVisibleChange('board', isLatestVisible),
            }}
            draftScope={unsentIn && { ...unsentIn, surface: { type: 'new-post' } }}
            returnToPostId={lastPostId}
            visible={visible && activeView === 'board'}
            compact={compact}
          />
        )}
      </div>

      <div
        hidden={activeView !== 'activity'}
        className={cn(
          activeView === 'activity' ? 'flex' : 'hidden',
          'min-h-0 flex-1 bg-muted',
          compact ? 'p-0' : 'p-3',
          preferencesTakeOver && 'max-md:hidden'
        )}
      >
        <ActivityPanel
          activity={controller.activity}
          hasEarlierActivity={Boolean(controller.activityCursor)}
          loading={controller.loading}
          loadingEarlier={controller.loadingEarlierActivity}
          error={controller.error}
          earlierError={controller.earlierActivityError}
          visible={visible && activeView === 'activity'}
          compact={compact}
          onRetry={controller.retry}
          onLoadEarlier={controller.loadEarlierActivity}
          onLatestVisibleChange={(isLatestVisible) =>
            handleLatestVisibleChange('activity', isLatestVisible)
          }
          onDiscuss={onDiscussActivity}
        />
      </div>
    </section>
  );
}
