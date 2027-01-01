'use client';

import { AtSign, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import { focusOutline } from '@/components/ui/controlStyles';
import { mentionsToText, textToMentions } from '@/lib/socialMentions';
import {
  SOCIAL_MESSAGE_MAX_LENGTH,
  type SocialAuthor,
  type SocialMessage,
  type SocialReactionEmoji,
  type SocialReportReason,
} from '@/types/social';

import DiscussionContextCard from './DiscussionContextCard';
import GiphyMessageMedia from './GiphyMessageMedia';
import { destructiveQuietButton, quietButton } from './chatButtonStyles';
import { MessageReactions, ReactionPicker, useMessageReactions } from './MessageReactions';
import { MessageDeleteConfirm, MessageEditForm } from './OwnMessageControls';
import SafeSocialText from './SafeSocialText';
import { formatSocialTime, MemberTag } from './SocialAuthor';
import SocialBlockButton from './SocialBlockButton';
import SocialRemoveButton from './SocialRemoveButton';
import SocialReportButton from './SocialReportButton';

/** The report form, and the confirmations of a block or a removal, open above this row. */
const DIALOG = '[role="dialog"], [role="alertdialog"]';

interface ChatMessageRowProps {
  message: SocialMessage;
  /** The day heading to print above this message; null when it shares the previous one's day. */
  day: string | null;
  /** True when this message continues the previous author's run: no name or time shown, sits closer. */
  continuation: boolean;
  /** This author's colour in the conversation (see `assignMemberColours`). */
  colourIndex: number;
  /** The viewer's league member id: a message that mentions it gets the mention outline. */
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
 * One chat message, after the chat mockups the owner approved on 2026-11-30: the name and time sit on
 * one line above a slim flat bubble, with a small square of the coach's colour in place of an avatar.
 * The member's own messages sit on the right on tint. Direction is carried by position and by the
 * accessible name, never by colour alone. Actions stay behind one
 * options button that appears on hover or focus (always on touch screens), so a quiet
 * conversation is not a column of buttons.
 */
export default function ChatMessageRow({
  message,
  day,
  continuation,
  colourIndex,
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

  // Another member's message that mentions you gets a blue outline.
  const mentionOutline = mentionsViewer && !own && !editing;

  const tone = removed
    ? 'border border-dashed border-border'
    : mentionOutline
      ? 'border-2 border-primary bg-card'
      : editing
        ? 'border border-border bg-card'
        : own
          ? 'bg-secondary'
          : 'bg-muted/60';

  function closeOptions(): void {
    setOptionsOpen(false);
    setOwnAction(null);
  }

  useEffect(() => {
    if (!optionsOpen || editing) return;

    // On a phone the chat panel is a dialog too, and it holds this row.
    const inDialogAbove = (element: Element | null) => {
      const dialog = element?.closest(DIALOG);
      return Boolean(dialog && !dialog.contains(optionsTriggerRef.current));
    };

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (
        optionsPanelRef.current?.contains(target) ||
        optionsTriggerRef.current?.contains(target) ||
        (target instanceof Element && inDialogAbove(target))
      ) {
        return;
      }
      setOptionsOpen(false);
      setOwnAction(null);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (inDialogAbove(document.activeElement)) return;
      // The chat panel closes on an Escape nobody has used.
      event.preventDefault();
      setOptionsOpen(false);
      setOwnAction(null);
      optionsTriggerRef.current?.focus();
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [editing, optionsOpen]);

  // The options open under the message, which can be below the edge of the list or the keyboard.
  useEffect(() => {
    if (optionsOpen) optionsPanelRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [deleting, optionsOpen]);

  return (
    <li className={`relative ${day || !continuation ? 'mt-4 first:mt-0' : 'mt-1'}`}>
      {day ? (
        <div className="mb-3 flex justify-center">
          <time className="text-[0.6875rem] font-semibold uppercase tracking-wider text-muted-foreground">
            {day}
          </time>
        </div>
      ) : null}

      <p
        className={
          continuation
            ? 'sr-only'
            : `mb-1 flex min-w-0 items-center gap-x-1.5 text-xs text-muted-foreground ${own ? 'justify-end' : ''}`
        }
      >
        {own ? (
          <span className="sr-only">You</span>
        ) : continuation ? null : (
          <>
            <MemberTag author={message.author} colourIndex={colourIndex} />
            <span className="truncate font-display text-[0.8125rem] font-bold text-foreground">
              {message.author?.displayName || 'Former member'}
            </span>
            <span className="truncate">{message.author?.teamName || 'Team unavailable'}</span>
          </>
        )}
        <time className="shrink-0 tabular-nums" dateTime={message.createdAt}>
          {formatSocialTime(message.createdAt)}
        </time>
      </p>

      <div className={`group flex items-center gap-1 ${own ? 'flex-row-reverse' : ''}`}>
        <article
          aria-label={`${mentionsViewer ? 'Message mentioning you' : 'Message'} from ${authorName}`}
          className={`min-w-0 px-3 py-1.5 ${editing ? 'flex-1' : 'max-w-[80%]'} ${tone}`}
        >
          {removed ? (
            <p className="text-sm italic text-muted-foreground">Message removed</p>
          ) : (
            <>
              {mentionOutline ? (
                <span className="mb-0.5 inline-flex items-center gap-1 text-xs font-bold text-primary">
                  <AtSign className="size-3" aria-hidden="true" />
                  Mentions you
                </span>
              ) : null}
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
                <SafeSocialText value={message.content} mentions={mentions} />
              ) : null}
              {message.gif ? <GiphyMessageMedia gif={message.gif} /> : null}
              {message.editedAt && !editing ? (
                <p className="text-right text-[0.6875rem] text-muted-foreground">Edited</p>
              ) : null}
            </>
          )}
        </article>

        {hasOptions && !editing ? (
          <button
            ref={optionsTriggerRef}
            type="button"
            aria-label={`Message options for ${own ? 'your message' : `${authorName}’s message`}`}
            aria-expanded={optionsOpen}
            aria-controls={optionsId}
            onClick={() => (optionsOpen ? closeOptions() : setOptionsOpen(true))}
            className={`-my-0.5 inline-flex size-11 shrink-0 items-center justify-center rounded-cut text-muted-foreground transition-[opacity,background-color,color] hover:bg-secondary hover:text-foreground hover:opacity-100 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100 ${focusOutline} ${
              optionsOpen ? 'opacity-100' : 'opacity-60'
            }`}
          >
            <MoreHorizontal className="size-4" aria-hidden="true" />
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

      {hasOptions && optionsOpen && !editing ? (
        <div ref={optionsPanelRef} id={optionsId}>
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
                  own={own}
                  onReact={(emoji, reacted) => {
                    react(emoji, reacted);
                    closeOptions();
                    optionsTriggerRef.current?.focus();
                  }}
                />
              ) : null}
              <div className={`mt-1 flex flex-wrap gap-2 ${own ? 'justify-end' : ''}`}>
                {canEditOwn ? (
                  <button
                    type="button"
                    onClick={() => setOwnAction('edit')}
                    className={quietButton}
                  >
                    <Pencil className="size-3.5" aria-hidden="true" />
                    Edit
                  </button>
                ) : null}
                {canDeleteOwn ? (
                  <button
                    type="button"
                    onClick={() => setOwnAction('delete')}
                    className={destructiveQuietButton}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    Delete
                  </button>
                ) : null}
                {!own ? (
                  <SocialReportButton
                    label="message"
                    onReport={(reason, details) => onReport(message.id, reason, details)}
                  />
                ) : null}
                {!own ? <SocialBlockButton coach={message.author} onBlock={onBlock} /> : null}
                {canManage && !(own && canDeleteOwn) ? (
                  <SocialRemoveButton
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
