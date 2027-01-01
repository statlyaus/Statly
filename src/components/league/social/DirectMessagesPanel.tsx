'use client';

import { ArrowLeft, EyeOff, Mail, Plus, Search, UserX } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { alertStyles, buttonStyles, fieldStyles, focusInset } from '@/components/ui/controlStyles';
import { useIsPhone } from '@/hooks/useIsPhone';
import { cn } from '@/lib/utils';
import {
  SOCIAL_MESSAGE_MAX_LENGTH,
  type SocialAuthor,
  type SocialMention,
  type SocialReportReason,
} from '@/types/social';

import ChatMessageRow from './ChatMessageRow';
import SocialBlockButton from './SocialBlockButton';
import { assignMemberColours, formatSocialTime, memberColourIndex } from './SocialAuthor';
import { isMessageContinuation, messageDay, TIMELINE_PAGE_HEIGHT } from './socialTimelineHelpers';
import { GIPHY_WEB_SDK_KEY } from './giphyClient';
import GiphyPicker from './GiphyPicker';
import SocialComposer from './SocialComposer';
import SocialReportButton from './SocialReportButton';
import ShowNewButton from './ShowNewButton';
import { useDirectMessages, type DirectConversationSummary } from './useDirectMessages';
import { useTimelineScroll } from './useTimelineScroll';

function formatPreview(conversation: DirectConversationSummary): string {
  const last = conversation.lastMessage;
  if (!last) return 'No messages yet';
  if (last.moderationStatus === 'removed' || last.deletedAt) return 'Message removed';
  if (last.content.trim()) {
    const prefix = last.isOwn ? 'You: ' : '';
    return `${prefix}${last.content}`;
  }
  if (last.gif) return last.isOwn ? 'You sent a GIF' : 'Sent a GIF';
  return 'Message';
}

export interface DirectMessagesPanelProps {
  leagueId: string;
  /** With the coach's user id, names where an unsent message is kept. */
  seasonId?: string;
  currentUserId?: string;
  canPublish: boolean;
  canManage: boolean;
  mutedUntil?: string | null;
  mentionableMembers: readonly SocialMention[];
  onReportMessage: (
    messageId: string,
    reason: SocialReportReason,
    details?: string
  ) => Promise<void>;
  onReportCoach: (memberId: string, reason: SocialReportReason, details?: string) => Promise<void>;
  onBlockCoach: (coach: SocialAuthor) => Promise<void>;
  /** The open thread, when the page keeps it in its address. */
  conversationId?: string | null;
  onConversationChange?: (conversationId: string | null) => void;
  compact?: boolean;
  active?: boolean;
}

export default function DirectMessagesPanel({
  leagueId,
  seasonId,
  currentUserId,
  canPublish,
  canManage,
  mutedUntil,
  mentionableMembers,
  onReportMessage,
  onReportCoach,
  onBlockCoach,
  conversationId,
  onConversationChange,
  compact = false,
  active = true,
}: DirectMessagesPanelProps): React.JSX.Element {
  const isPhone = useIsPhone();
  const dm = useDirectMessages({
    leagueId,
    currentUserId,
    active,
    linkedConversationId: conversationId,
    onConversationChange,
  });
  const [pickerOpen, setPickerOpen] = useState(false);
  const [coachQuery, setCoachQuery] = useState('');
  const { scrollRef, onScroll, newCount, beforeLoadEarlier, jumpToLatest } = useTimelineScroll({
    items: dm.messages,
    visible: active,
    loadingEarlier: dm.loadingEarlier,
    followOwn: true,
  });

  const inThread = Boolean(dm.activeConversationId || dm.draftRecipient);
  const isFormerMember = dm.activeConversation?.isFormerMember ?? false;
  const muted = Boolean(mutedUntil && new Date(mutedUntil).getTime() > Date.now());
  const otherCoach = dm.activeConversation?.otherCoach;
  const recipientId = otherCoach?.memberId ?? dm.draftRecipient?.memberId;
  // A thread opened from its address can show before the list says whose it is.
  const recipientKnown = Boolean(dm.activeConversation ?? dm.draftRecipient);
  const canSendInThread = canPublish && !muted && !isFormerMember && recipientKnown;

  const threadTitle = dm.activeConversation
    ? dm.activeConversation.otherCoach.teamName || dm.activeConversation.otherCoach.displayName
    : (dm.draftRecipient?.teamName ?? 'Direct message');

  const threadSubtitle = dm.activeConversation
    ? dm.activeConversation.isFormerMember
      ? 'Former member · Read-only'
      : dm.activeConversation.otherCoach.displayName
    : 'New direct message';

  const filteredCoaches = useMemo(() => {
    const normalized = coachQuery.trim().toLowerCase();
    if (!normalized) return mentionableMembers;
    return mentionableMembers.filter((coach) => coach.teamName.toLowerCase().includes(normalized));
  }, [coachQuery, mentionableMembers]);

  const memberColours = useMemo(
    () => assignMemberColours(dm.messages.map((message) => message.author)),
    [dm.messages]
  );

  const headingRef = useRef<HTMLHeadingElement>(null);
  const lastConversationRef = useRef<HTMLButtonElement>(null);
  const newMessageRef = useRef<HTMLButtonElement>(null);
  const [lastConversationId, setLastConversationId] = useState<string | null>(null);
  if (dm.activeConversationId && dm.activeConversationId !== lastConversationId) {
    setLastConversationId(dm.activeConversationId);
  }
  // The inbox and a thread replace each other, so whatever was pressed has left the screen.
  const wasInThreadRef = useRef(false);
  useEffect(() => {
    if (wasInThreadRef.current === inThread) return;
    wasInThreadRef.current = inThread;
    if (inThread) headingRef.current?.focus();
    else (lastConversationRef.current ?? newMessageRef.current)?.focus();
  }, [inThread]);

  if (inThread) {
    return (
      <section
        aria-label={`Direct message with ${threadTitle}`}
        className="flex min-h-0 flex-1 flex-col overflow-hidden bg-card text-foreground"
      >
        <div className="flex flex-wrap items-center gap-x-2 border-b border-border bg-card px-3 py-2">
          {/* The buttons drop to a line of their own when the coach's name would be squeezed. */}
          <div className="flex min-w-0 flex-1 basis-64 items-center gap-2">
            <button
              type="button"
              onClick={() => dm.closeThread()}
              className={cn(buttonStyles({ variant: 'ghost', size: 'sm' }), 'px-2')}
              aria-label="Back to direct messages"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              <span>Inbox</span>
            </button>
            <div className="min-w-0">
              <h2
                ref={headingRef}
                tabIndex={-1}
                className="truncate text-sm font-semibold text-foreground outline-none max-md:whitespace-normal max-md:break-words"
              >
                {threadTitle}
              </h2>
              <p className="truncate text-xs text-muted-foreground">{threadSubtitle}</p>
            </div>
          </div>
          {dm.activeConversationId ? (
            <div className="ml-auto flex shrink-0 items-center gap-1 max-md:[&_button]:min-h-11">
              {otherCoach?.memberId ? (
                <SocialReportButton
                  label={threadTitle}
                  onReport={(reason, details) =>
                    onReportCoach(otherCoach.memberId ?? '', reason, details)
                  }
                />
              ) : null}
              <SocialBlockButton coach={otherCoach ?? null} onBlock={onBlockCoach} />
              <button
                type="button"
                disabled={dm.hidingConversationId === dm.activeConversationId}
                onClick={() => {
                  if (dm.activeConversationId) {
                    void dm.hideConversation(dm.activeConversationId);
                  }
                }}
                className={cn(buttonStyles({ variant: 'ghost', size: 'sm' }), 'shrink-0')}
                aria-label={`Hide conversation with ${threadTitle}`}
              >
                <EyeOff className="size-4" aria-hidden="true" />
                <span>Hide</span>
              </button>
            </div>
          ) : null}
        </div>

        {isFormerMember ? (
          <div
            role="status"
            className="flex items-center gap-2 border-b border-border bg-secondary px-3 py-2 text-xs text-muted-foreground"
          >
            <UserX className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>
              This coach has left the league. Past messages remain readable, but new messages are
              disabled.
            </span>
          </div>
        ) : null}

        <div className="relative min-h-0 flex-1">
          <div
            ref={scrollRef}
            className={`h-full overflow-y-auto px-4 py-4 ${compact ? 'min-h-0' : `max-md:min-h-0 ${TIMELINE_PAGE_HEIGHT}`}`}
            aria-busy={dm.loadingMessages || dm.loadingEarlier}
            onScroll={onScroll}
          >
            {dm.messagesCursor ? (
              <div className="mb-4 flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    beforeLoadEarlier();
                    void dm.loadEarlierMessages();
                  }}
                  disabled={dm.loadingEarlier}
                  className={buttonStyles({ size: 'sm' })}
                >
                  {dm.loadingEarlier ? 'Loading…' : 'Load earlier messages'}
                </button>
                {dm.earlierError ? (
                  <p role="alert" className="text-sm text-destructive-text">
                    {dm.earlierError}
                  </p>
                ) : null}
              </div>
            ) : null}

            {dm.loadingMessages && dm.messages.length === 0 ? (
              <p role="status" className="py-10 text-center text-sm text-muted-foreground">
                Loading direct messages…
              </p>
            ) : dm.messagesError && dm.messages.length === 0 ? (
              <div
                className={alertStyles({
                  tone: 'error',
                  className: 'mx-auto max-w-sm p-4 text-center',
                })}
              >
                <p role="alert" className="text-sm font-medium text-destructive-text">
                  {dm.messagesError}
                </p>
                {dm.activeConversationId ? (
                  <button
                    type="button"
                    onClick={dm.retryMessages}
                    className={buttonStyles({
                      variant: 'outline',
                      size: 'sm',
                      className: 'mt-3',
                    })}
                  >
                    Try again
                  </button>
                ) : null}
              </div>
            ) : dm.messages.length === 0 ? (
              <div className="py-10 text-center text-sm text-muted-foreground">
                <p className="font-medium text-foreground">Start a private conversation</p>
                <p className="mt-1">
                  Send a message to {threadTitle} to open your 1-to-1 direct message thread.
                </p>
              </div>
            ) : (
              <ol>
                {dm.messages.map((message, index) => {
                  const previous = dm.messages[index - 1];
                  const currentDay = messageDay(message.createdAt);
                  const previousDay = previous ? messageDay(previous.createdAt) : null;
                  return (
                    <ChatMessageRow
                      key={message.id}
                      message={message}
                      day={currentDay === previousDay ? null : currentDay}
                      continuation={isMessageContinuation(message, previous)}
                      colourIndex={memberColourIndex(message.author, memberColours)}
                      canManage={canManage}
                      canEdit={canSendInThread}
                      onReport={onReportMessage}
                      onBlock={onBlockCoach}
                      onRemove={dm.removeMessage}
                      onEdit={dm.editMessage}
                      onDelete={dm.deleteMessage}
                    />
                  );
                })}
              </ol>
            )}
          </div>
          <ShowNewButton count={newCount} noun="message" onClick={jumpToLatest} />
        </div>

        {!isFormerMember ? (
          <div
            className={cn(
              'px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-1',
              !compact && 'max-md:pb-2'
            )}
          >
            <SocialComposer
              label={`Message ${threadTitle}`}
              placeholder={
                muted
                  ? 'You are temporarily muted in this league'
                  : canPublish
                    ? `Message ${threadTitle}…`
                    : 'Accept community standards above to send messages'
              }
              submitLabel="Send"
              maxLength={SOCIAL_MESSAGE_MAX_LENGTH}
              submitOnEnter
              compact={compact || isPhone}
              draftScope={
                currentUserId && seasonId && recipientId
                  ? {
                      userId: currentUserId,
                      leagueId,
                      leagueSeasonId: seasonId,
                      surface: { type: 'direct-message', memberId: recipientId },
                    }
                  : undefined
              }
              disabled={!canSendInThread}
              pending={dm.sending}
              error={dm.submitError}
              onDismissError={dm.clearSubmitError}
              leadingAction={
                GIPHY_WEB_SDK_KEY ? (
                  <GiphyPicker
                    compact={compact || isPhone}
                    disabled={!canSendInThread || dm.sending}
                    onSelect={async (gif, idempotencyKey) => {
                      try {
                        await dm.sendMessage('', idempotencyKey, gif);
                      } catch (error) {
                        // The picker shows this failure; the message box would offer to retry the text.
                        dm.clearSubmitError();
                        throw error;
                      }
                    }}
                  />
                ) : undefined
              }
              onSubmit={async (value, idempotencyKey) => {
                await dm.sendMessage(value, idempotencyKey);
              }}
            />
          </div>
        ) : null}
      </section>
    );
  }

  return (
    <section
      aria-label="Direct messages"
      className="flex min-h-0 flex-1 flex-col overflow-hidden bg-card text-foreground"
    >
      <div className="flex items-center justify-between gap-2 border-b border-border bg-card px-3 py-2">
        <p className="text-xs text-muted-foreground">Private chats with coaches in this league.</p>
        <button
          ref={newMessageRef}
          type="button"
          onClick={() => setPickerOpen((open) => !open)}
          aria-expanded={pickerOpen}
          className={buttonStyles({
            variant: 'primary',
            size: 'sm',
            className: 'shrink-0 whitespace-nowrap',
          })}
        >
          <Plus className="size-4" aria-hidden="true" />
          <span>New message</span>
        </button>
      </div>

      {pickerOpen ? (
        <div className="border-b border-border bg-secondary/50 p-3 max-md:flex max-md:min-h-0 max-md:flex-col">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor={`dm-coach-search-${leagueId}`}
              className="text-xs font-semibold uppercase tracking-wide text-muted-foreground"
            >
              Choose a coach
            </label>
            <button
              type="button"
              onClick={() => {
                setPickerOpen(false);
                setCoachQuery('');
              }}
              className={buttonStyles({
                variant: 'ghost',
                size: 'sm',
              })}
            >
              Cancel
            </button>
          </div>
          <div className="relative mt-2">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              id={`dm-coach-search-${leagueId}`}
              type="search"
              enterKeyHint="search"
              value={coachQuery}
              onChange={(event) => setCoachQuery(event.target.value)}
              placeholder="Filter coaches by team name…"
              className={cn(fieldStyles({ size: 'sm' }), 'pl-8')}
            />
          </div>
          {filteredCoaches.length === 0 ? (
            <p className="mt-2 text-xs text-muted-foreground">No matching coaches found.</p>
          ) : (
            <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto max-md:max-h-none max-md:min-h-0">
              {filteredCoaches.map((coach) => (
                <li key={coach.memberId}>
                  <button
                    type="button"
                    disabled={dm.openingCoach}
                    onClick={() => {
                      setPickerOpen(false);
                      setCoachQuery('');
                      void dm.startConversationWithCoach({
                        memberId: coach.memberId,
                        teamName: coach.teamName,
                      });
                    }}
                    className={buttonStyles({
                      variant: 'ghost',
                      size: 'sm',
                      className: 'w-full justify-between bg-card px-3 text-left font-medium',
                    })}
                  >
                    <span className="min-w-0 truncate max-md:flex-1 max-md:whitespace-normal max-md:break-words">
                      {coach.teamName}
                    </span>
                    <span className="text-xs text-muted-foreground">Message</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      <div className="flex-1 overflow-y-auto px-1 py-2 max-md:min-h-0" aria-busy={dm.loadingList}>
        {dm.listError ? (
          <div className={alertStyles({ tone: 'error', className: 'mb-3 p-3 text-sm' })}>
            <p role="alert" className="font-medium text-destructive-text">
              {dm.listError}
            </p>
            <button
              type="button"
              onClick={() => void dm.refreshConversations()}
              className={buttonStyles({
                variant: 'outline',
                size: 'sm',
                className: 'mt-2',
              })}
            >
              Retry
            </button>
          </div>
        ) : null}

        {dm.loadingList && dm.conversations.length === 0 ? (
          <p role="status" className="py-10 text-center text-sm text-muted-foreground">
            Loading direct messages…
          </p>
        ) : dm.conversations.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <Mail className="size-8 text-muted-foreground" aria-hidden="true" />
            <p className="mt-3 text-sm font-semibold text-foreground">No direct messages yet</p>
            <p className="mt-1 max-w-xs text-xs text-muted-foreground">
              Start a private conversation with another coach to negotiate trades or chat 1-to-1.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {dm.conversations.map((conversation) => {
              const name = conversation.otherCoach.teamName || conversation.otherCoach.displayName;
              const preview = formatPreview(conversation);
              const timestamp = conversation.latestActivityAt
                ? formatSocialTime(conversation.latestActivityAt)
                : null;
              return (
                <li
                  key={conversation.id}
                  className="flex items-stretch gap-1 transition-colors hover:bg-muted/60"
                >
                  <button
                    ref={conversation.id === lastConversationId ? lastConversationRef : undefined}
                    type="button"
                    onClick={() => void dm.openConversation(conversation.id)}
                    className={cn(
                      'flex min-w-0 flex-1 items-center justify-between gap-3 px-3 py-2.5 text-left',
                      focusInset
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-semibold text-foreground max-md:whitespace-normal max-md:break-words">
                          {name}
                        </span>
                        {conversation.isFormerMember ? (
                          <span className="shrink-0 rounded-cut bg-secondary px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                            Former member
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">{preview}</p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      {timestamp ? (
                        <span className="text-xs text-muted-foreground">{timestamp}</span>
                      ) : null}
                      {conversation.unread > 0 ? (
                        <span className="inline-flex min-h-5 min-w-5 items-center justify-center rounded-cut bg-product-accent px-1.5 text-xs font-bold text-product-accent-foreground">
                          <span className="sr-only">{conversation.unread} unread</span>
                          <span aria-hidden="true">
                            {conversation.unread > 99 ? '99+' : conversation.unread}
                          </span>
                        </span>
                      ) : null}
                    </div>
                  </button>
                  <button
                    type="button"
                    disabled={dm.hidingConversationId === conversation.id}
                    onClick={() => void dm.hideConversation(conversation.id)}
                    aria-label={`Hide conversation with ${name}`}
                    title="Hide conversation"
                    className={cn(
                      'inline-flex min-w-11 shrink-0 items-center justify-center px-2 text-muted-foreground transition hover:bg-secondary hover:text-foreground',
                      focusInset
                    )}
                  >
                    <EyeOff className="size-4" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
