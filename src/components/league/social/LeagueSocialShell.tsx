'use client';

import { Settings } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';

import { buttonStyles, focusOutline } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import type {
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
import { useLeagueSocial } from './useLeagueSocial';

export type LeagueSocialView = SocialChannel;

export interface LeagueSocialShellProps {
  leagueId: string;
  currentUserId?: string;
  /** The one view this screen shows: league chat, the message board (Posts) or Activity. */
  view?: LeagueSocialView;
  initialPostId?: string;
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

export default function LeagueSocialShell({
  leagueId,
  currentUserId,
  view = 'chat',
  initialPostId,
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
  const loadedInitialPostRef = useRef<string | null>(null);
  const activeView = view;
  const [chatMode, setChatMode] = useState<'league' | 'dm'>('league');
  const [selectedPostId, setSelectedPostId] = useState<string | null>(initialPostId ?? null);
  const [showPreferences, setShowPreferences] = useState(false);
  const preferencesId = useId();
  const [acceptingStandards, setAcceptingStandards] = useState(false);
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
  const selectedPost = controller.posts.find((post) => post.id === selectedPostId) ?? null;
  const selectedThread = selectedPostId ? controller.threads[selectedPostId] : undefined;

  useEffect(() => {
    if (!initialPostId || loadedInitialPostRef.current === initialPostId) return;
    loadedInitialPostRef.current = initialPostId;
    setSelectedPostId(initialPostId);
    void controller.loadReplies(initialPostId);
  }, [controller.loadReplies, initialPostId]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      setDocumentVisible(document.visibilityState === 'visible');
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, []);

  useEffect(() => {
    if (!visible || !documentVisible || controller.loading || !latestVisible[activeView]) return;
    void controller.markRead(activeView);
  }, [activeView, controller, documentVisible, latestVisible, visible]);

  const handleLatestVisibleChange = useCallback((channel: SocialChannel, isVisible: boolean) => {
    setLatestVisible((current) =>
      current[channel] === isVisible ? current : { ...current, [channel]: isVisible }
    );
  }, []);

  function handleSelectPost(post: SocialPost): void {
    handleLatestVisibleChange('board', false);
    setSelectedPostId(post.id);
    void controller.loadReplies(post.id);
  }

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
      className={`flex min-w-0 flex-col overflow-hidden border border-border bg-muted text-foreground ${
        compact ? 'min-h-0' : 'min-h-[36rem]'
      } ${className}`}
      aria-label={title}
    >
      <div className={compact ? 'bg-muted' : 'border-b border-border bg-card px-3 pt-3'}>
        {showHeader ? (
          <div className="flex items-start justify-between gap-3 px-1 pb-3">
            <div>
              <h1 className="font-display text-3xl font-bold leading-[1.08] text-foreground">
                {title}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">{VIEW_DESCRIPTIONS[activeView]}</p>
            </div>
            {settingsButton}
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
        {controller.summary && !controller.summary.standardsAccepted ? (
          <div className={` border border-brand-bar bg-secondary p-3 ${compact ? 'm-3' : 'mb-3'}`}>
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

      <div
        hidden={activeView !== 'chat'}
        className={`${activeView === 'chat' ? 'flex' : 'hidden'} min-h-0 flex-1 flex-col bg-muted ${
          compact ? 'p-0' : 'p-3'
        }`}
      >
        <div
          className={cn(
            'flex shrink-0 items-center gap-1.5 border-b border-border bg-card px-2 py-1.5',
            compact ? '' : 'mb-2 rounded-cut border'
          )}
          aria-label="Chat channels"
        >
          <button
            type="button"
            aria-pressed={chatMode === 'league'}
            onClick={() => setChatMode('league')}
            className={cn(
              'inline-flex min-h-9 items-center gap-1.5 rounded-cut px-3 text-xs font-semibold transition-colors',
              chatMode === 'league'
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:bg-secondary hover:text-foreground',
              focusOutline
            )}
          >
            <span>League chat</span>
            {(controller.summary?.unread.chat ?? 0) > 0 && chatMode !== 'league' ? (
              <span className="inline-flex min-h-4 min-w-4 items-center justify-center rounded-cut bg-brand-bar px-1 text-[11px] font-bold text-brand-bar-foreground">
                {controller.summary?.unread.chat}
              </span>
            ) : null}
          </button>
          <button
            type="button"
            aria-pressed={chatMode === 'dm'}
            onClick={() => setChatMode('dm')}
            className={cn(
              'inline-flex min-h-9 items-center gap-1.5 rounded-cut px-3 text-xs font-semibold transition-colors',
              chatMode === 'dm'
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:bg-secondary hover:text-foreground',
              focusOutline
            )}
          >
            <span>Direct messages</span>
            {(controller.summary?.unread.conversations ?? 0) > 0 ? (
              <span className="inline-flex min-h-4 min-w-4 items-center justify-center rounded-cut bg-brand-bar px-1 text-[11px] font-bold text-brand-bar-foreground">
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
            leagueId={leagueId}
            currentUserId={currentUserId}
            canPublish={controller.summary?.canPublish ?? false}
            canManage={controller.summary?.canManage ?? false}
            mutedUntil={controller.summary?.mutedUntil}
            mentionableMembers={controller.summary?.mentionableMembers ?? []}
            onReportMessage={(messageId, reason, details) =>
              controller.reportContent('message', messageId, reason, details)
            }
            onRemoveMessage={(messageId, reason) =>
              controller.moderateContent('message', messageId, reason)
            }
            onEditMessage={controller.editMessage}
            onDeleteMessage={controller.deleteMessage}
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
              submitError: controller.submitError,
            }}
            permissions={{
              canPublish: controller.summary?.canPublish ?? false,
              canManage: controller.summary?.canManage ?? false,
              mutedUntil: controller.summary?.mutedUntil,
            }}
            composer={{
              label: composerLabel,
              draftScope:
                currentUserId && controller.summary
                  ? {
                      userId: currentUserId,
                      leagueId,
                      leagueSeasonId: controller.summary.seasonId,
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
              onRemove: (messageId, reason) =>
                controller.moderateContent('message', messageId, reason),
              onEdit: controller.editMessage,
              onDelete: controller.deleteMessage,
            }}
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
            post={selectedPost}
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
              },
              onRetry: () => controller.loadReplies(selectedPost.id),
              onLoadMore: () => controller.loadReplies(selectedPost.id, true),
              onReply: (body, idempotencyKey) =>
                controller.createReply(selectedPost.id, body, idempotencyKey),
              onUpdatePost: async (input) => {
                await controller.updatePost(selectedPost.id, input);
              },
              onRemovePost: (reason) => controller.moderateContent('post', selectedPost.id, reason),
              onRemoveReply: (replyId, reason) =>
                controller.moderateContent('reply', replyId, reason),
              onReport: (contentType, contentId, reason, details) =>
                controller.reportContent(contentType, contentId, reason, details),
            }}
            visible={visible && activeView === 'board'}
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
            visible={visible && activeView === 'board'}
            compact={compact}
          />
        )}
      </div>

      <div
        hidden={activeView !== 'activity'}
        className={`${activeView === 'activity' ? 'flex' : 'hidden'} min-h-0 flex-1 bg-muted ${
          compact ? 'p-0' : 'p-3'
        }`}
      >
        <ActivityPanel
          activity={controller.activity}
          hasEarlierActivity={Boolean(controller.activityCursor)}
          loading={controller.loading}
          loadingEarlier={controller.loadingEarlierActivity}
          error={controller.error}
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
