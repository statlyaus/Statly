'use client';

import { ChevronLeft, EyeOff, Mail, MoreHorizontal, Plus, Search, UserX } from 'lucide-react';
import Link from 'next/link';
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';

import {
  alertStyles,
  buttonStyles,
  fieldStyles,
  floatingStyles,
  focusInset,
} from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import {
  SOCIAL_MESSAGE_MAX_LENGTH,
  type SocialAuthor,
  type SocialMention,
  type SocialReportReason,
} from '@/types/social';

import ChatAnnouncer from './ChatAnnouncer';
import ChatMessageRow from './ChatMessageRow';
import SocialBlockButton from './SocialBlockButton';
import { assignMemberColours, ChatAvatar, coachTeamHref, memberColourIndex } from './SocialAuthor';
import {
  followsPause,
  isMessageContinuation,
  messageDay,
  messageWhen,
  TIMELINE_PAGE_HEIGHT,
} from './socialTimelineHelpers';
import { GIPHY_WEB_SDK_KEY } from './giphyClient';
import GiphyPicker from './GiphyPicker';
import NewMessagesLine from './NewMessagesLine';
import SocialComposer from './SocialComposer';
import { getSocialComposerDraftKey, type SocialComposerDraftScope } from './socialComposerDraft';
import SocialReportButton from './SocialReportButton';
import { menuItem } from './chatButtonStyles';
import { useMenuDismiss } from './useMenuDismiss';
import ShowNewButton from './ShowNewButton';
import {
  useDirectMessages,
  type DirectConversationSummary,
  type DraftDirectRecipient,
} from './useDirectMessages';
import UnsentMessageRow from './UnsentMessageRow';
import { useTimelineScroll } from './useTimelineScroll';
import { useUnreadDivider } from './useUnreadDivider';
import { useUnsentMessages } from './useUnsentMessages';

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
  /** The viewer's league member id, so their own reactions stand out. */
  viewerMemberId?: string | null;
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
  /** A thread has its own header, so the tabs above make way for it. */
  onThreadOpenChange?: (open: boolean) => void;
  /** A coach to open a thread with straight away. */
  requestedCoach?: DraftDirectRecipient | null;
  onCoachRequested?: () => void;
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
  viewerMemberId,
  mentionableMembers,
  onReportMessage,
  onReportCoach,
  onBlockCoach,
  conversationId,
  onConversationChange,
  onThreadOpenChange,
  requestedCoach,
  onCoachRequested,
  compact = false,
  active = true,
}: DirectMessagesPanelProps): React.JSX.Element {
  const dm = useDirectMessages({
    leagueId,
    currentUserId,
    active,
    linkedConversationId: conversationId,
    onConversationChange,
  });
  const { showInbox, startConversationWithCoach } = dm;
  useEffect(() => {
    if (!requestedCoach) return;
    // Leaves any other coach's thread first, so nothing typed meanwhile goes to the wrong person, and
    // an error shows in the list.
    showInbox();
    void startConversationWithCoach(requestedCoach);
    onCoachRequested?.();
  }, [onCoachRequested, requestedCoach, showInbox, startConversationWithCoach]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [threadOptionsOpen, setThreadOptionsOpen] = useState(false);
  const threadTriggerRef = useRef<HTMLButtonElement | null>(null);
  const threadMenuRef = useRef<HTMLDivElement | null>(null);
  useMenuDismiss({
    open: threadOptionsOpen,
    triggerRef: threadTriggerRef,
    insideRefs: [threadMenuRef],
    onClose: () => setThreadOptionsOpen(false),
  });
  const [coachQuery, setCoachQuery] = useState('');
  const inThread = Boolean(dm.activeConversationId || dm.draftRecipient);
  useEffect(() => {
    onThreadOpenChange?.(inThread);
    return () => onThreadOpenChange?.(false);
  }, [inThread, onThreadOpenChange]);
  const isFormerMember = dm.activeConversation?.isFormerMember ?? false;
  const muted = Boolean(mutedUntil && new Date(mutedUntil).getTime() > Date.now());
  const otherCoach = dm.activeConversation?.otherCoach;
  const recipientId = otherCoach?.memberId ?? dm.draftRecipient?.memberId;
  // A thread opened from its address can show before the list says whose it is.
  const recipientKnown = Boolean(dm.activeConversation ?? dm.draftRecipient);
  const canSendInThread = canPublish && !muted && !isFormerMember && recipientKnown;
  const draftScope: SocialComposerDraftScope | undefined =
    currentUserId && seasonId && recipientId
      ? {
          userId: currentUserId,
          leagueId,
          leagueSeasonId: seasonId,
          surface: { type: 'direct-message', memberId: recipientId },
        }
      : undefined;

  const { timeline, unsentById, add, retry, discard } = useUnsentMessages({
    storageKey: draftScope ? `${getSocialComposerDraftKey(draftScope)}:unsent` : undefined,
    messages: dm.messages,
    send: async ({ content, key }) => {
      try {
        return await dm.sendMessage(content, key);
      } catch (error) {
        // The message itself shows this failure.
        dm.clearSubmitError();
        throw error;
      }
    },
  });
  const firstUnreadId = useUnreadDivider(
    active && !dm.loadingMessages && dm.messages.length > 0 ? dm.activeConversationId : null,
    dm.messages,
    dm.activeConversation?.unread ?? 0
  );
  const { scrollRef, onScroll, newCount, away, beforeLoadEarlier, jumpToLatest } =
    useTimelineScroll({
      items: timeline,
      visible: active,
      loadingEarlier: dm.loadingEarlier,
      followOwn: true,
      onReachStart:
        dm.messagesCursor && !dm.earlierError ? () => void dm.loadEarlierMessages() : undefined,
    });

  // A coach with no thread yet has only a team name to show.
  const draftCoach = dm.draftRecipient
    ? { userId: '', displayName: '', teamName: dm.draftRecipient.teamName }
    : null;
  const threadTeamHref = isFormerMember
    ? null
    : coachTeamHref(
        leagueId,
        otherCoach ??
          (dm.draftRecipient ? { ...dm.draftRecipient, userId: '', displayName: '' } : null)
      );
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
        <div className="relative flex items-center gap-2.5 border-b border-border bg-card py-2 pl-1 pr-2">
          <button
            type="button"
            onClick={() => {
              setThreadOptionsOpen(false);
              dm.closeThread();
            }}
            className={cn(buttonStyles({ variant: 'ghost' }), '-mr-1.5 size-11 px-0')}
            aria-label="Back to direct messages"
          >
            <ChevronLeft className="size-5" aria-hidden="true" />
          </button>
          <div className="relative flex min-h-11 min-w-0 flex-1 items-center gap-2.5">
            <ChatAvatar author={otherCoach ?? draftCoach} />
            <div className="min-w-0 flex-1">
              <h2
                ref={headingRef}
                tabIndex={-1}
                className="truncate font-display text-sm font-bold text-foreground outline-none"
              >
                {threadTeamHref ? (
                  // The link covers the symbol and both lines.
                  <Link
                    href={threadTeamHref}
                    title={`${threadTitle} team page`}
                    className="underline-offset-2 outline-none after:absolute after:inset-0 after:rounded-cut hover:underline focus-visible:after:outline-2 focus-visible:after:outline-ring"
                  >
                    {threadTitle}
                  </Link>
                ) : (
                  threadTitle
                )}
              </h2>
              {threadSubtitle === threadTitle ? null : (
                <p className="truncate text-xs text-muted-foreground">{threadSubtitle}</p>
              )}
            </div>
          </div>
          {dm.activeConversationId ? (
            <button
              type="button"
              ref={threadTriggerRef}
              onClick={() => setThreadOptionsOpen((open) => !open)}
              aria-expanded={threadOptionsOpen}
              aria-label={`Options for ${threadTitle}`}
              className={cn(buttonStyles({ variant: 'ghost' }), 'size-11 shrink-0 px-0')}
            >
              <MoreHorizontal className="size-5" aria-hidden="true" />
            </button>
          ) : null}
          {dm.activeConversationId && threadOptionsOpen ? (
            <div
              ref={threadMenuRef}
              className={cn(floatingStyles(), 'absolute right-2 top-full z-20 -mt-1 w-56 p-1.5')}
            >
              <button
                type="button"
                disabled={dm.hidingConversationId === dm.activeConversationId}
                onClick={() => {
                  setThreadOptionsOpen(false);
                  if (dm.activeConversationId) void dm.hideConversation(dm.activeConversationId);
                }}
                className={menuItem}
                aria-label={`Hide conversation with ${threadTitle}`}
              >
                <EyeOff className="size-4" aria-hidden="true" />
                Hide
              </button>
              {otherCoach?.memberId ? (
                <SocialReportButton
                  menu
                  label={threadTitle}
                  onReport={(reason, details) =>
                    onReportCoach(otherCoach.memberId ?? '', reason, details)
                  }
                />
              ) : null}
              <SocialBlockButton menu coach={otherCoach ?? null} onBlock={onBlockCoach} />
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
            className={`h-full overflow-y-auto overscroll-contain px-4 py-4 ${compact ? 'min-h-0' : `max-md:min-h-0 ${TIMELINE_PAGE_HEIGHT}`}`}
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
            ) : timeline.length === 0 ? (
              <div className="py-10 text-center text-sm text-muted-foreground">
                <p className="font-medium text-foreground">Start a private conversation</p>
                <p className="mt-1">
                  Send a message to {threadTitle} to open your 1-to-1 direct message thread.
                </p>
              </div>
            ) : (
              <ol>
                {timeline.map((message, index) => {
                  const previous = timeline[index - 1];
                  const continuation = isMessageContinuation(message, previous);
                  const unsent = unsentById.get(message.id);
                  if (unsent) {
                    return (
                      <UnsentMessageRow
                        key={message.id}
                        message={unsent}
                        continuation={continuation}
                        onRetry={retry}
                        onDiscard={discard}
                      />
                    );
                  }
                  const currentDay = messageDay(message.createdAt);
                  const previousDay = previous ? messageDay(previous.createdAt) : null;
                  return (
                    <Fragment key={message.id}>
                      {message.id === firstUnreadId ? <NewMessagesLine /> : null}
                      <ChatMessageRow
                        message={message}
                        day={currentDay === previousDay ? null : currentDay}
                        continuation={continuation && message.id !== firstUnreadId}
                        named={false}
                        timed={followsPause(message, previous)}
                        colourIndex={memberColourIndex(message.author, memberColours)}
                        canManage={canManage}
                        canEdit={canSendInThread}
                        onReport={onReportMessage}
                        onBlock={onBlockCoach}
                        onRemove={dm.removeMessage}
                        onEdit={dm.editMessage}
                        onDelete={dm.deleteMessage}
                        onReact={dm.reactToMessage}
                        viewerMemberId={viewerMemberId}
                      />
                    </Fragment>
                  );
                })}
              </ol>
            )}
          </div>
          <ChatAnnouncer messages={dm.messages} active={active} />
          <ShowNewButton count={newCount} away={away} noun="message" onClick={jumpToLatest} />
        </div>

        {!isFormerMember ? (
          <div
            className={cn(
              'border-t border-border px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5',
              !compact && 'max-md:pb-2'
            )}
          >
            <SocialComposer
              emoji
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
              compact
              draftScope={draftScope}
              disabled={!canSendInThread}
              queued
              leadingAction={
                GIPHY_WEB_SDK_KEY ? (
                  <GiphyPicker
                    compact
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
              onSubmit={add}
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
      <div className="flex min-h-[3.75rem] items-center justify-between gap-2 border-b border-border bg-card px-4 py-2">
        {pickerOpen ? (
          <label
            htmlFor={`dm-coach-search-${leagueId}`}
            className="font-display text-sm font-bold text-foreground"
          >
            Choose a coach
          </label>
        ) : (
          <p className="text-sm text-muted-foreground">Private to you and one coach</p>
        )}
        <button
          ref={newMessageRef}
          type="button"
          onClick={() => {
            setPickerOpen(!pickerOpen);
            setCoachQuery('');
          }}
          className={buttonStyles({
            variant: pickerOpen ? 'ghost' : 'outline',
            size: 'sm',
            className: 'shrink-0 whitespace-nowrap',
          })}
        >
          {pickerOpen ? null : <Plus className="size-4" aria-hidden="true" />}
          {pickerOpen ? 'Cancel' : 'New message'}
        </button>
      </div>

      {pickerOpen ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="relative px-4 py-3">
            <Search
              className="pointer-events-none absolute left-7 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <input
              id={`dm-coach-search-${leagueId}`}
              type="search"
              enterKeyHint="search"
              value={coachQuery}
              onChange={(event) => setCoachQuery(event.target.value)}
              placeholder="Search by team name…"
              className={cn(fieldStyles({ size: 'sm' }), 'pl-9')}
            />
          </div>
          {filteredCoaches.length === 0 ? (
            <p className="px-4 py-3 text-sm text-muted-foreground">No matching coaches found.</p>
          ) : (
            <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-2">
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
                    className={cn(
                      'flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-muted/60 active:bg-muted disabled:opacity-60',
                      focusInset
                    )}
                  >
                    <ChatAvatar
                      author={
                        // A coach already written to shows their team's symbol.
                        dm.conversations.find(
                          ({ otherCoach }) => otherCoach.memberId === coach.memberId
                        )?.otherCoach ?? { ...coach, userId: '', displayName: coach.teamName }
                      }
                    />
                    <span className="min-w-0 break-words text-sm font-semibold text-foreground max-md:text-base">
                      {coach.teamName}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      <div
        className={cn('flex-1 overflow-y-auto max-md:min-h-0', pickerOpen && 'hidden')}
        aria-busy={dm.loadingList}
      >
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
                ? messageWhen(conversation.latestActivityAt)
                : null;
              return (
                <li
                  key={conversation.id}
                  className="group flex items-stretch transition-colors hover:bg-muted/60 active:bg-muted"
                >
                  <button
                    ref={conversation.id === lastConversationId ? lastConversationRef : undefined}
                    type="button"
                    onClick={() => void dm.openConversation(conversation.id)}
                    className={cn(
                      'flex min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left',
                      focusInset
                    )}
                  >
                    <ChatAvatar author={conversation.otherCoach} large />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-display text-[0.9375rem] font-bold text-foreground">
                          {name}
                        </span>
                        {conversation.isFormerMember ? (
                          <span className="shrink-0 rounded-cut bg-secondary px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                            Former member
                          </span>
                        ) : null}
                      </div>
                      <p
                        className={cn(
                          'mt-0.5 truncate text-sm',
                          conversation.unread > 0
                            ? 'font-semibold text-foreground'
                            : 'text-muted-foreground'
                        )}
                      >
                        {preview}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1 self-start pt-0.5">
                      {timestamp ? (
                        <span className="text-xs text-muted-foreground">{timestamp}</span>
                      ) : null}
                      {conversation.unread > 0 ? (
                        <span className="inline-flex min-h-5 min-w-5 items-center justify-center rounded-full bg-product-accent px-1.5 text-xs font-bold text-product-accent-foreground">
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
                      // A phone hides a thread from the options inside it.
                      'inline-flex w-11 shrink-0 items-center justify-center text-muted-foreground opacity-0 transition hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:hidden',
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
