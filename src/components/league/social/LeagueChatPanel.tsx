'use client';

import { MessageCircle } from 'lucide-react';

import { alertStyles, buttonStyles } from '@/components/ui/controlStyles';
import { formatLeagueTime } from '@/lib/leagueTime';
import { cn } from '@/lib/utils';
import {
  SOCIAL_MESSAGE_MAX_LENGTH,
  type CreateSocialMessageInput,
  type SocialAuthor,
  type SocialDiscussionContext,
  type SocialMention,
  type SocialMessage,
  type SocialReportReason,
} from '@/types/social';

import ChatMessageRow from './ChatMessageRow';
import DiscussionContextCard from './DiscussionContextCard';
import GiphyPicker from './GiphyPicker';
import ShowNewButton from './ShowNewButton';
import { assignMemberColours, memberColourIndex } from './SocialAuthor';
import SocialComposer from './SocialComposer';
import type { SocialComposerDraftScope } from './socialComposerDraft';
import { isMessageContinuation, messageDay, TIMELINE_PAGE_HEIGHT } from './socialTimelineHelpers';
import { useLinkedMessage } from './useLinkedMessage';
import { useTimelineScroll } from './useTimelineScroll';

export interface SocialMemberPermissions {
  canPublish: boolean;
  canManage: boolean;
  mutedUntil?: string | null;
}

export interface LeagueChatStatus {
  hasEarlierMessages: boolean;
  loading: boolean;
  loadingEarlier: boolean;
  sending: boolean;
  error?: string | null;
  /** Why the last "Load earlier messages" failed. */
  earlierError?: string | null;
  submitError?: string | null;
}

export interface LeagueChatComposerConfig {
  label?: string;
  draftScope?: SocialComposerDraftScope;
  context?: SocialDiscussionContext | null;
  onClearContext?: () => void;
  onDismissSubmitError?: () => void;
}

export interface LeagueChatActions {
  onRetry: () => Promise<void> | void;
  onLoadEarlier: () => Promise<void> | void;
  onSend: (input: CreateSocialMessageInput) => Promise<void>;
  onReport: (messageId: string, reason: SocialReportReason, details?: string) => Promise<void>;
  onBlock: (author: SocialAuthor) => Promise<void>;
  onRemove: (messageId: string, reason: string) => Promise<void>;
  /** Saves an edit to the member's own message. Omit to hide the control. */
  onEdit?: (messageId: string, content: string) => Promise<void>;
  /** Deletes the member's own message. Omit to hide the control. */
  onDelete?: (messageId: string) => Promise<void>;
  onLatestVisibleChange?: (visible: boolean) => void;
}

export interface LeagueChatPanelProps {
  messages: SocialMessage[];
  status: LeagueChatStatus;
  permissions: SocialMemberPermissions;
  actions: LeagueChatActions;
  composer?: LeagueChatComposerConfig;
  /** The message a link or notice points at: found, scrolled to and marked. */
  linkedMessageId?: string;
  /** The viewer's league member id, so messages that mention them stand out. */
  viewerMemberId?: string | null;
  /** Who the composer's `@` picker offers. */
  mentionableMembers?: readonly SocialMention[];
  visible?: boolean;
  compact?: boolean;
}

export default function LeagueChatPanel({
  messages,
  status,
  permissions,
  actions,
  composer,
  linkedMessageId,
  viewerMemberId,
  mentionableMembers,
  visible = true,
  compact = false,
}: LeagueChatPanelProps): React.JSX.Element {
  const { hasEarlierMessages, loading, loadingEarlier, sending, error, earlierError, submitError } =
    status;
  const { canPublish, canManage, mutedUntil } = permissions;
  const {
    onLatestVisibleChange,
    onRetry,
    onLoadEarlier,
    onSend,
    onReport,
    onBlock,
    onRemove,
    onEdit,
    onDelete,
  } = actions;
  const composerLabel = composer?.label ?? 'Message league chat';
  const draftScope = composer?.draftScope;
  const composerContext = composer?.context;
  const onClearComposerContext = composer?.onClearContext;
  const onDismissSubmitError = composer?.onDismissSubmitError;
  const visibleMessages = messages.filter((message) => message.type !== 'system');
  // Distinct colours for everyone in the loaded conversation, so coaches are told apart at a glance.
  const memberColours = assignMemberColours(visibleMessages.map((message) => message.author));
  const muted = Boolean(mutedUntil && new Date(mutedUntil).getTime() > Date.now());

  const { scrollRef, onScroll, newCount, beforeLoadEarlier, jumpToLatest } = useTimelineScroll({
    items: visibleMessages,
    visible,
    loadingEarlier,
    followOwn: true,
    onLatestVisibleChange,
  });

  function loadEarlier(): void {
    beforeLoadEarlier();
    void onLoadEarlier();
  }
  // After the scroll above, which opens the list at its newest message.
  const { messageRef: linkedMessageRef, notice: linkedMessageNotice } = useLinkedMessage({
    messageId: linkedMessageId,
    messages: visibleMessages,
    ready: !loading && !error,
    hasEarlier: hasEarlierMessages,
    loadingEarlier,
    earlierError,
    loadEarlier,
  });

  async function sendWithContext(input: Omit<CreateSocialMessageInput, 'context'>): Promise<void> {
    await onSend({
      ...input,
      ...(composerContext ? { context: composerContext } : {}),
    });
    onClearComposerContext?.();
  }

  return (
    <section
      aria-label="League chat"
      className="flex min-h-0 flex-1 flex-col overflow-hidden bg-card text-foreground"
    >
      {linkedMessageId ? (
        <p
          role="status"
          className={
            linkedMessageNotice
              ? 'border-b border-border bg-secondary px-4 py-2 text-sm text-foreground'
              : 'sr-only'
          }
        >
          {linkedMessageNotice}
        </p>
      ) : null}
      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollRef}
          className={`h-full overflow-y-auto px-4 py-4 ${compact ? 'min-h-0' : `max-md:min-h-0 ${TIMELINE_PAGE_HEIGHT}`}`}
          aria-busy={loading || loadingEarlier}
          onScroll={onScroll}
        >
          {hasEarlierMessages ? (
            <div className="mb-4 flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={loadEarlier}
                disabled={loadingEarlier}
                className={buttonStyles({ size: 'sm' })}
              >
                {loadingEarlier ? 'Loading…' : 'Load earlier messages'}
              </button>
              {earlierError ? (
                <p role="alert" className="text-sm text-destructive-text">
                  {earlierError}
                </p>
              ) : null}
            </div>
          ) : null}

          {loading && messages.length === 0 ? (
            <p role="status" className="py-10 text-center text-sm text-muted-foreground">
              Loading league chat…
            </p>
          ) : error && messages.length === 0 ? (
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
          ) : visibleMessages.length === 0 ? (
            <div className="flex h-full min-h-48 flex-col items-center justify-center px-6 text-center">
              <MessageCircle className="size-8 text-muted-foreground" aria-hidden="true" />
              <p className="mt-3 text-sm font-semibold text-foreground">No messages yet</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Start the conversation with your league.
              </p>
            </div>
          ) : (
            <ol aria-label="League chat messages">
              {visibleMessages.map((message, index) => {
                const day = messageDay(message.createdAt);
                const previousDay =
                  index > 0 ? messageDay(visibleMessages[index - 1].createdAt) : null;
                return (
                  <ChatMessageRow
                    key={message.id}
                    message={message}
                    day={day !== previousDay ? day : null}
                    continuation={isMessageContinuation(message, visibleMessages[index - 1])}
                    colourIndex={memberColourIndex(message.author, memberColours)}
                    linkedRef={message.id === linkedMessageId ? linkedMessageRef : undefined}
                    viewerMemberId={viewerMemberId}
                    canManage={canManage}
                    canEdit={Boolean(onEdit && canPublish && !muted)}
                    onReport={onReport}
                    onBlock={onBlock}
                    onRemove={onRemove}
                    onEdit={onEdit}
                    onDelete={onDelete}
                  />
                );
              })}
            </ol>
          )}
        </div>

        <ShowNewButton count={newCount} noun="message" onClick={jumpToLatest} />
      </div>

      <footer
        className={cn(
          'bg-card px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-1',
          // The tab bar below the page already clears the home indicator.
          !compact && 'max-md:pb-2'
        )}
      >
        {!canPublish && !muted ? (
          <p role="status" className="py-2 text-center text-sm text-muted-foreground">
            Accept the community standards above before sending messages.
          </p>
        ) : muted ? (
          <p role="status" className="py-2 text-center text-sm text-muted-foreground">
            You can read chat, but cannot send until{' '}
            <time dateTime={mutedUntil ?? undefined}>
              {mutedUntil ? formatLeagueTime(mutedUntil, undefined) : 'the mute ends'}
            </time>
            .
          </p>
        ) : null}
        {canPublish && !muted ? (
          <>
            {composerContext ? (
              <DiscussionContextCard
                context={composerContext}
                onRemove={onClearComposerContext}
                label="Discussing"
              />
            ) : null}
            <SocialComposer
              label={composerLabel}
              placeholder="Message your league…"
              submitLabel="Send"
              maxLength={SOCIAL_MESSAGE_MAX_LENGTH}
              submitOnEnter
              pending={sending}
              error={submitError}
              onDismissError={onDismissSubmitError}
              draftScope={draftScope}
              mentionMembers={mentionableMembers}
              compact
              leadingAction={
                <GiphyPicker
                  compact
                  disabled={sending}
                  onSelect={async (gif, idempotencyKey) => {
                    try {
                      await sendWithContext({ content: '', gif, idempotencyKey });
                    } catch (error) {
                      // The picker shows this failure; the message box would offer to retry the text.
                      onDismissSubmitError?.();
                      throw error;
                    }
                  }}
                />
              }
              onSubmit={(content, idempotencyKey) => sendWithContext({ content, idempotencyKey })}
            />
          </>
        ) : null}
      </footer>
    </section>
  );
}
