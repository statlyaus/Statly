'use client';

import { MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useRef, useState, type RefObject } from 'react';

import { buttonStyles, floatingStyles, focusOutline } from '@/components/ui/controlStyles';
import { mentionsToText, textToMentions } from '@/lib/socialMentions';
import { cn } from '@/lib/utils';
import {
  SOCIAL_MESSAGE_MAX_LENGTH,
  type SocialAuthor,
  type SocialMessage,
  type SocialReactionEmoji,
  type SocialReportReason,
} from '@/types/social';

import DiscussionContextCard from './DiscussionContextCard';
import GiphyMessageMedia from './GiphyMessageMedia';
import { chatBubble, chatText } from './chatBubbleStyles';
import { destructiveMenuItem, menuItem } from './chatButtonStyles';
import { MessageReactions, ReactionPicker, useMessageReactions } from './MessageReactions';
import { MessageDeleteConfirm, MessageEditForm } from './OwnMessageControls';
import SafeSocialText from './SafeSocialText';
import { ChatAvatar, coachTeamHref, formatSocialTime } from './SocialAuthor';
import SocialBlockButton from './SocialBlockButton';
import SocialRemoveButton from './SocialRemoveButton';
import SocialReportButton from './SocialReportButton';
import { useMenuDismiss } from './useMenuDismiss';

/** A finger has no hover to show the options button, so it taps the message instead. */
const isTouch = () => window.matchMedia?.('(hover: none)').matches ?? false;

interface ChatMessageRowProps {
  message: SocialMessage;
  /** The day heading to print above this message; null when it shares the previous one's day. */
  day: string | null;
  /** True when this message continues the previous author's run: no team or name shown, sits closer. */
  continuation: boolean;
  /** False in a quick exchange, where the coach's own messages go without a time. */
  timed: boolean;
  /** False in a direct message, where the header already names the only other coach. */
  named?: boolean;
  /** This author's colour in the conversation (see `assignMemberColours`). */
  colourIndex: number;
  /** Set on the message a link points at, which is marked and can take focus. */
  linkedRef?: RefObject<HTMLElement | null>;
  /** The viewer's league member id: a message that mentions it gets the mention tint. */
  viewerMemberId?: string | null;
  canManage: boolean;
  /** The viewer may publish right now (standards accepted, not muted). */
  canEdit: boolean;
  onReport: (messageId: string, reason: SocialReportReason, details?: string) => Promise<void>;
  /** Blocks the coach who wrote the message. */
  onBlock: (author: SocialAuthor) => Promise<void>;
  onRemove: (messageId: string, reason: string) => Promise<void>;
  onEdit?: (messageId: string, content: string) => Promise<void>;
  onDelete?: (messageId: string) => Promise<void>;
  onReact?: (messageId: string, emoji: SocialReactionEmoji, reacted: boolean) => Promise<void>;
}

/**
 * One chat message. The team sits in a gutter on the left of everyone else's; the coach's own are
 * cobalt on the right. Who wrote it is carried by position, name and accessible name, never by colour
 * alone. Actions open from a button that shows on hover or focus, or from a tap on the message, so a
 * quiet conversation is only its words.
 */
export default function ChatMessageRow({
  message,
  day,
  continuation,
  timed,
  named = true,
  colourIndex,
  linkedRef,
  viewerMemberId,
  canManage,
  canEdit,
  onReport,
  onBlock,
  onRemove,
  onEdit,
  onDelete,
  onReact,
}: ChatMessageRowProps): React.JSX.Element {
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [ownAction, setOwnAction] = useState<'edit' | 'delete' | null>(null);
  const optionsId = useId();
  const optionsTriggerRef = useRef<HTMLButtonElement | null>(null);
  const optionsPanelRef = useRef<HTMLDivElement | null>(null);
  const ownBubbleRef = useRef<HTMLElement | null>(null);
  const bubbleRef = linkedRef ?? ownBubbleRef;

  const own = message.isOwn;
  const removed = message.moderationStatus === 'removed' || Boolean(message.deletedAt);
  const mentions = message.mentions ?? [];
  const mentionsViewer =
    !removed &&
    Boolean(viewerMemberId) &&
    mentions.some((mention) => mention.memberId === viewerMemberId);
  const authorName = message.author?.displayName ?? 'former member';
  const canEditOwn = Boolean(own && onEdit && canEdit && message.content);
  const canDeleteOwn = Boolean(own && onDelete);
  const viewer = viewerMemberId ?? '';
  const {
    reactions,
    react,
    error: reactionError,
  } = useMessageReactions(
    message.reactions ?? [],
    viewer,
    onReact && canEdit && viewer
      ? (emoji, reacted) => onReact(message.id, emoji, reacted)
      : undefined
  );
  const hasOptions =
    !removed && (!own || canManage || canEditOwn || canDeleteOwn || Boolean(react));
  const editing = ownAction === 'edit' && Boolean(onEdit);
  const deleting = ownAction === 'delete' && Boolean(onDelete);

  const gifOnly = Boolean(message.gif) && !message.content && !message.context;

  const tone = removed
    ? 'border border-dashed border-border'
    : editing
      ? 'border border-border bg-card'
      : gifOnly
        ? 'p-0'
        : mentionsViewer && !own
          ? 'bg-secondary'
          : undefined;

  function closeOptions(): void {
    setOptionsOpen(false);
    setOwnAction(null);
  }

  useMenuDismiss({
    open: optionsOpen && !editing,
    triggerRef: optionsTriggerRef,
    insideRefs: isTouch() ? [optionsPanelRef, bubbleRef] : [optionsPanelRef],
    onClose: closeOptions,
  });

  // The options open under the message, which can be below the edge of the list or the keyboard.
  useEffect(() => {
    if (optionsOpen) optionsPanelRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [deleting, optionsOpen]);

  const toggleOptions = () => (optionsOpen ? closeOptions() : setOptionsOpen(true));
  const canOpen = hasOptions && !editing;
  const displayName = message.author?.displayName || 'Former member';
  const teamName = message.author?.teamName || 'Team unavailable';
  const teamHref = coachTeamHref(message.leagueId, message.author);
  const avatar = <ChatAvatar author={message.author} colourIndex={colourIndex} />;
  const coachName = (
    <>
      <span
        className={cn(
          'truncate font-display text-[0.8125rem] font-bold text-foreground decoration-transparent underline-offset-2 transition-colors group-hover/coach:underline group-hover/coach:decoration-current',
          !named && 'sr-only'
        )}
      >
        {displayName}
      </span>
      {!named || teamName === displayName ? null : <span className="truncate">{teamName}</span>}
    </>
  );

  return (
    <li className={cn('relative', day || !continuation ? 'mt-5 first:mt-0' : 'mt-1')}>
      {day ? (
        <div className="mb-4 flex justify-center">
          <time className="text-xs font-semibold text-muted-foreground">{day}</time>
        </div>
      ) : null}

      <div className={cn('group/row flex gap-2.5', own && 'justify-end')}>
        {own ? null : continuation ? (
          <span className="w-8 shrink-0" />
        ) : teamHref ? (
          // The name beside it, or the thread's header, is the same link for a keyboard.
          <Link
            href={teamHref}
            tabIndex={-1}
            aria-hidden="true"
            className="relative size-8 shrink-0 after:absolute after:-inset-1.5 active:opacity-80"
          >
            {avatar}
          </Link>
        ) : (
          avatar
        )}
        <div
          className={cn(
            'flex min-w-0 flex-col',
            own ? 'items-end' : 'items-start',
            editing
              ? 'flex-1'
              : cn(
                  'max-w-[min(82%,34rem)]',
                  // Room for the symbol on one side and the options button on the other.
                  !own && '[@media(hover:hover)]:max-w-[min(82%,34rem,calc(100%-5.75rem))]'
                )
          )}
        >
          <p
            className={
              continuation || ((own || !named) && !timed)
                ? 'sr-only'
                : 'mb-1 flex max-w-full items-baseline gap-x-1.5 text-xs text-muted-foreground'
            }
          >
            {own ? (
              <span className="sr-only">You</span>
            ) : continuation ? null : named && teamHref ? (
              <Link
                href={teamHref}
                title={`${teamName} team page`}
                className={cn(
                  'group/coach relative flex min-w-0 items-baseline gap-x-1.5 rounded-sm after:absolute after:-top-3 after:bottom-0 after:inset-x-0',
                  focusOutline
                )}
              >
                {coachName}
              </Link>
            ) : (
              coachName
            )}
            <time className="shrink-0 tabular-nums" dateTime={message.createdAt}>
              {formatSocialTime(message.createdAt)}
            </time>
          </p>

          <div className={cn('relative min-w-0', editing ? 'w-full' : 'max-w-full')}>
            {/* The button beside it does the same for a keyboard or a screen reader. */}
            {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions */}
            <article
              ref={bubbleRef}
              tabIndex={linkedRef ? -1 : undefined}
              aria-label={`${mentionsViewer ? 'Message mentioning you' : 'Message'} from ${authorName}`}
              onClick={(event) => {
                const pressed = event.target as Element;
                if (canOpen && isTouch() && !pressed.closest('a, button, dialog')) toggleOptions();
              }}
              className={cn(
                chatBubble(own, continuation, tone),
                // A finger sees its press land, and which message the menu is for.
                canOpen && '[@media(hover:none)]:active:opacity-80',
                linkedRef && 'outline-2 outline-offset-2 outline-ring',
                optionsOpen && !editing && 'outline-2 outline-offset-2 outline-border'
              )}
            >
              {removed ? (
                <p className="text-sm italic text-muted-foreground">Message removed</p>
              ) : (
                <>
                  {message.context ? (
                    <DiscussionContextCard context={message.context} leagueId={message.leagueId} />
                  ) : null}
                  {editing && onEdit ? (
                    <MessageEditForm
                      // Mentions edit as `@Team Name` and go back to tokens on save.
                      initialContent={mentionsToText(message.content, mentions)}
                      maxLength={SOCIAL_MESSAGE_MAX_LENGTH}
                      onCancel={closeOptions}
                      onSave={async (content) => {
                        await onEdit(message.id, textToMentions(content, mentions));
                        closeOptions();
                      }}
                    />
                  ) : message.content ? (
                    <SafeSocialText
                      value={message.content}
                      mentions={mentions}
                      className={chatText(own)}
                    />
                  ) : null}
                  {message.gif ? <GiphyMessageMedia gif={message.gif} /> : null}
                </>
              )}
            </article>

            {canOpen ? (
              <button
                ref={optionsTriggerRef}
                type="button"
                aria-label={`Message options for ${own ? 'your message' : `${authorName}’s message`}`}
                aria-expanded={optionsOpen}
                aria-controls={optionsId}
                onClick={toggleOptions}
                className={cn(
                  buttonStyles({ variant: 'ghost', size: 'sm' }),
                  'absolute top-1/2 size-11 -translate-y-1/2 px-0 text-muted-foreground focus-visible:opacity-100 group-hover/row:opacity-100 [@media(hover:none)]:pointer-events-none',
                  // On a phone it lies over the message, so a screen reader's tap lands there too.
                  '[@media(hover:none)]:inset-0 [@media(hover:none)]:m-0 [@media(hover:none)]:size-auto [@media(hover:none)]:translate-none [@media(hover:none)]:bg-transparent',
                  own ? 'right-full mr-1' : 'left-full ml-1',
                  optionsOpen
                    ? 'bg-muted text-foreground [@media(hover:none)]:opacity-0'
                    : 'opacity-0'
                )}
              >
                <MoreHorizontal className="size-4 [@media(hover:none)]:hidden" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          {removed ? null : (
            <MessageReactions
              reactions={reactions}
              error={reactionError}
              viewerMemberId={viewer}
              own={own}
              onReact={react}
            />
          )}
          {message.editedAt && !editing && !removed ? (
            <p className="mt-0.5 px-1 text-[0.6875rem] text-muted-foreground">Edited</p>
          ) : null}
        </div>
      </div>

      {canOpen && optionsOpen ? (
        <div
          ref={optionsPanelRef}
          id={optionsId}
          className={cn(
            floatingStyles(),
            'absolute top-full z-20 mt-1 w-max scroll-mb-3 p-1.5',
            own ? 'right-0 max-w-full' : 'left-10 max-w-[calc(100%-2.5rem)]'
          )}
        >
          {deleting && onDelete ? (
            <MessageDeleteConfirm
              onCancel={() => setOwnAction(null)}
              onDelete={async () => {
                await onDelete(message.id);
                closeOptions();
              }}
            />
          ) : (
            <>
              {react ? (
                <ReactionPicker
                  reactions={reactions}
                  viewerMemberId={viewer}
                  onReact={(emoji, reacted) => {
                    react(emoji, reacted);
                    closeOptions();
                    optionsTriggerRef.current?.focus();
                  }}
                />
              ) : null}
              <div className={cn('flex flex-col', react && 'mt-1.5 border-t border-border pt-1.5')}>
                {canEditOwn ? (
                  <button type="button" onClick={() => setOwnAction('edit')} className={menuItem}>
                    <Pencil className="size-4" aria-hidden="true" />
                    Edit
                  </button>
                ) : null}
                {canDeleteOwn ? (
                  <button
                    type="button"
                    onClick={() => setOwnAction('delete')}
                    className={destructiveMenuItem}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                    Delete
                  </button>
                ) : null}
                {!own ? (
                  <SocialReportButton
                    menu
                    label="message"
                    onReport={(reason, details) => onReport(message.id, reason, details)}
                  />
                ) : null}
                {!own ? <SocialBlockButton menu coach={message.author} onBlock={onBlock} /> : null}
                {canManage && !(own && canDeleteOwn) ? (
                  <SocialRemoveButton
                    menu
                    label="message"
                    onRemove={(reason) => onRemove(message.id, reason)}
                  />
                ) : null}
              </div>
            </>
          )}
        </div>
      ) : null}
    </li>
  );
}
