'use client';

import { MessageCircle } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { alertStyles, buttonStyles } from '@/components/ui/controlStyles';
import { formatLeagueTime } from '@/lib/leagueTime';
import { cn } from '@/lib/utils';
import type {
  CreateSocialMessageInput,
  SocialAuthor,
  SocialDiscussionContext,
  SocialMention,
  SocialMessage,
  SocialReportReason,
} from '@/types/social';

import ChatMessageRow from './ChatMessageRow';
import DiscussionContextCard from './DiscussionContextCard';
import GiphyPicker from './GiphyPicker';
import { assignMemberColours, memberColourIndex } from './SocialAuthor';
import SocialComposer from './SocialComposer';
import type { SocialComposerDraftScope } from './socialComposerDraft';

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
  /** The viewer's league member id, so messages that mention them stand out. */
  viewerMemberId?: string | null;
  /** Who the composer's `@` picker offers. */
  mentionableMembers?: readonly SocialMention[];
  visible?: boolean;
  compact?: boolean;
}

const BOTTOM_THRESHOLD_PX = 72;
const MESSAGE_GROUP_WINDOW_MS = 5 * 60 * 1000;

function isNearBottom(element: HTMLElement): boolean {
  return element.scrollHeight - element.scrollTop - element.clientHeight <= BOTTOM_THRESHOLD_PX;
}

function messageDay(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return 'Unknown date';
  return new Intl.DateTimeFormat('en-AU', { dateStyle: 'full' }).format(parsed);
}

function messageAuthorKey(message: SocialMessage): string {
  return (
    message.author?.userId ??
    `${message.author?.displayName ?? 'former-member'}:${message.author?.teamName ?? ''}`
  );
}

function isMessageContinuation(message: SocialMessage, previous?: SocialMessage): boolean {
  if (!previous || messageDay(message.createdAt) !== messageDay(previous.createdAt)) return false;
  if (messageAuthorKey(message) !== messageAuthorKey(previous)) return false;
  const currentTime = new Date(message.createdAt).getTime();
  const previousTime = new Date(previous.createdAt).getTime();
  return (
    Number.isFinite(currentTime) &&
    Number.isFinite(previousTime) &&
    currentTime >= previousTime &&
    currentTime - previousTime <= MESSAGE_GROUP_WINDOW_MS
  );
}

export default function LeagueChatPanel({
  messages,
  status,
  permissions,
  actions,
  composer,
  viewerMemberId,
  mentionableMembers,
  visible = true,
  compact = false,
}: LeagueChatPanelProps): React.JSX.Element {
  const { hasEarlierMessages, loading, loadingEarlier, sending, error, submitError } = status;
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
  const scrollRef = useRef<HTMLDivElement>(null);
  const previousLastIdRef = useRef<string | null>(null);
  const previousScrollHeightRef = useRef<number | null>(null);
  const hasInitializedRef = useRef(false);
  const [newMessageCount, setNewMessageCount] = useState(0);
  const visibleMessages = messages.filter((message) => message.type !== 'system');
  // Distinct colours for everyone in the loaded conversation, so coaches are told apart at a glance.
  const memberColours = assignMemberColours(visibleMessages.map((message) => message.author));
  const latestMessage = visibleMessages.at(-1);
  const muted = Boolean(mutedUntil && new Date(mutedUntil).getTime() > Date.now());

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!visible || !element) {
      onLatestVisibleChange?.(false);
      return;
    }
    onLatestVisibleChange?.(isNearBottom(element));
  }, [onLatestVisibleChange, visible]);

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element || previousScrollHeightRef.current === null || loadingEarlier) return;
    element.scrollTop += element.scrollHeight - previousScrollHeightRef.current;
    previousScrollHeightRef.current = null;
  }, [loadingEarlier, messages.length]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!visible || !element || !latestMessage) return;

    if (!hasInitializedRef.current) {
      element.scrollTop = element.scrollHeight;
      hasInitializedRef.current = true;
      previousLastIdRef.current = latestMessage.id;
      onLatestVisibleChange?.(true);
      return;
    }

    if (previousLastIdRef.current === latestMessage.id) return;
    const shouldFollow = latestMessage.isOwn || isNearBottom(element);
    previousLastIdRef.current = latestMessage.id;

    if (shouldFollow) {
      element.scrollTop = element.scrollHeight;
      setNewMessageCount(0);
      onLatestVisibleChange?.(true);
    } else {
      setNewMessageCount((count) => count + 1);
    }
  }, [latestMessage, onLatestVisibleChange, visible]);

  function handleLoadEarlier(): void {
    if (scrollRef.current) {
      previousScrollHeightRef.current = scrollRef.current.scrollHeight;
    }
    void onLoadEarlier();
  }

  function jumpToLatest(): void {
    const element = scrollRef.current;
    if (element) element.scrollTop = element.scrollHeight;
    setNewMessageCount(0);
    onLatestVisibleChange?.(true);
  }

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
      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollRef}
          className={`h-full overflow-y-auto px-4 py-4 ${compact ? 'min-h-0' : 'min-h-64 max-md:min-h-0'}`}
          aria-busy={loading || loadingEarlier}
          onScroll={(event) => {
            const latestIsVisible = isNearBottom(event.currentTarget);
            onLatestVisibleChange?.(latestIsVisible);
            if (latestIsVisible) {
              setNewMessageCount(0);
            }
          }}
        >
          {hasEarlierMessages ? (
            <div className="mb-4 flex justify-center">
              <button
                type="button"
                onClick={handleLoadEarlier}
                disabled={loadingEarlier}
                className={buttonStyles({ size: 'sm' })}
              >
                {loadingEarlier ? 'Loading…' : 'Load earlier messages'}
              </button>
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

        {newMessageCount > 0 ? (
          <button
            type="button"
            onClick={jumpToLatest}
            className={buttonStyles({
              variant: 'primary',
              size: 'sm',
              className: 'absolute bottom-3 left-1/2 z-10 -translate-x-1/2 shadow-hard',
            })}
          >
            {newMessageCount === 1 ? 'Show 1 new message' : `Show ${newMessageCount} new messages`}
          </button>
        ) : null}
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
              maxLength={1000}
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
