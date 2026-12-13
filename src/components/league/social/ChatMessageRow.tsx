'use client';

import { AtSign, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

import { focusOutline } from '@/components/ui/controlStyles';
import { mentionsToText, textToMentions } from '@/lib/socialMentions';
import type { SocialMessage, SocialReportReason } from '@/types/social';

import DiscussionContextCard from './DiscussionContextCard';
import GiphyMessageMedia from './GiphyMessageMedia';
import { MessageDeleteConfirm, MessageEditForm } from './OwnMessageControls';
import SafeSocialText from './SafeSocialText';
import { formatSocialTime, memberColourStyle, SocialAvatar } from './SocialAuthor';
import SocialRemoveButton from './SocialRemoveButton';
import SocialReportButton from './SocialReportButton';

const quietButton = `inline-flex min-h-8 items-center gap-1 rounded-cut px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground active:bg-accent ${focusOutline}`;

const destructiveQuietButton =
  'inline-flex min-h-8 items-center gap-1 rounded-cut px-2 text-xs font-medium text-destructive-text transition-colors hover:bg-destructive-soft active:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

interface ChatMessageRowProps {
  message: SocialMessage;
  /** The day heading to print above this message; null when it shares the previous one's day. */
  day: string | null;
  /** True when this message continues the previous author's run: no avatar or name, sits closer. */
  continuation: boolean;
  /** This author's colour in the conversation (see `assignMemberColours`). */
  colourIndex: number;
  /** The viewer's league member id: a message that mentions it gets the mention outline. */
  viewerMemberId?: string | null;
  canManage: boolean;
  /** The viewer may publish right now (standards accepted, not muted). */
  canEdit: boolean;
  onReport: (messageId: string, reason: SocialReportReason, details?: string) => Promise<void>;
  onRemove: (messageId: string, reason: string) => Promise<void>;
  onEdit?: (messageId: string, content: string) => Promise<void>;
  onDelete?: (messageId: string) => Promise<void>;
}

/**
 * One chat message as a bubble, after the Ronas IT "Web Chat UI" reference: the name and time sit
 * inside the bubble, a rounded-square avatar sits beside the last bubble of a run, and the
 * member's own messages sit on the right, filled with the action colour. Direction is
 * carried by position and by the accessible name, never by colour alone. Actions stay behind one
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
  onRemove,
  onEdit,
  onDelete,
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
  const hasOptions = !removed && (!own || canManage || canEditOwn || canDeleteOwn);
  const editing = ownAction === 'edit' && Boolean(onEdit);
  const deleting = ownAction === 'delete' && Boolean(onDelete);

  // The editor is a form: it sits on a plain surface, not on the filled bubble.
  const filled = own && !removed && !editing;
  // Another member's message that mentions you: blue outline (your own stays filled cobalt).
  const mentionOutline = mentionsViewer && !own && !editing;

  const tone = removed
    ? 'border-dashed border-border bg-transparent'
    : mentionOutline
      ? 'border-2 border-primary border-l-4 border-l-[color:var(--member)] bg-card'
      : filled
        ? 'ground-cobalt border-transparent'
        : editing
          ? 'border-border bg-card'
          : 'border-border border-l-4 border-l-[color:var(--member)] bg-card';

  function closeOptions(): void {
    setOptionsOpen(false);
    setOwnAction(null);
  }

  useEffect(() => {
    if (!optionsOpen || editing) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (
        optionsPanelRef.current?.contains(target) ||
        optionsTriggerRef.current?.contains(target) ||
        (target instanceof Element && target.closest('[role="dialog"]'))
      ) {
        return;
      }
      setOptionsOpen(false);
      setOwnAction(null);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (document.activeElement?.closest('[role="dialog"]')) return;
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

  return (
    <li
      style={memberColourStyle(colourIndex)}
      className={day || !continuation ? 'mt-4 first:mt-0' : 'mt-1'}
    >
      {day ? (
        <div className="mb-3 flex justify-center">
          <time className="text-[0.6875rem] font-semibold uppercase tracking-wider text-muted-foreground">
            {day}
          </time>
        </div>
      ) : null}

      <div className={`group flex items-start gap-2 ${own ? 'flex-row-reverse' : ''}`}>
        {!continuation ? (
          <SocialAvatar author={message.author} colourIndex={colourIndex} />
        ) : (
          <span className="w-10 shrink-0" aria-hidden="true" />
        )}

        <article
          aria-label={`${mentionsViewer ? 'Message mentioning you' : 'Message'} from ${authorName}`}
          className={`min-w-0 border px-3.5 py-2 ${editing ? 'flex-1' : 'max-w-[75%]'} ${tone}`}
        >
          {removed ? (
            <p className="text-sm italic text-muted-foreground">Message removed</p>
          ) : (
            <>
              {continuation ? null : own ? (
                <span className="sr-only">You</span>
              ) : (
                <p className="flex min-w-0 items-baseline gap-x-1.5 text-xs">
                  <span className="truncate font-semibold text-[color:var(--member)]">
                    {message.author?.displayName || 'Former member'}
                  </span>
                  <span className="truncate text-muted-foreground">
                    {message.author?.teamName || 'Team unavailable'}
                  </span>
                </p>
              )}
              {mentionOutline ? (
                <span className="mb-0.5 inline-flex items-center gap-1 text-xs font-bold text-primary">
                  <AtSign className="size-3" aria-hidden="true" />
                  Mentions you
                </span>
              ) : null}
              {message.context ? <DiscussionContextCard context={message.context} /> : null}
              {editing && onEdit ? (
                <MessageEditForm
                  // Mentions edit as `@Team Name` and go back to tokens on save.
                  initialContent={mentionsToText(message.content, mentions)}
                  maxLength={1000}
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
                  className={
                    filled
                      ? '!text-brand-bar-foreground [&_a]:!text-brand-bar-foreground [&_a]:!decoration-brand-bar-foreground [&_a]:focus-visible:!ring-brand-bar-foreground [&_[data-mention]]:!bg-brand-bar-foreground [&_[data-mention]]:!text-brand-bar'
                      : ''
                  }
                />
              ) : null}
              {message.gif ? <GiphyMessageMedia gif={message.gif} /> : null}
              {editing ? null : (
                <p className="mt-0.5 flex justify-end gap-1.5 text-[0.6875rem] tabular-nums text-muted-foreground">
                  {message.editedAt ? <span>Edited</span> : null}
                  <time dateTime={message.createdAt}>{formatSocialTime(message.createdAt)}</time>
                </p>
              )}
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
            className={`inline-flex size-11 shrink-0 items-center justify-center rounded-cut text-muted-foreground transition-[opacity,background-color,color] hover:bg-secondary hover:text-foreground hover:opacity-100 focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100 ${focusOutline} ${
              optionsOpen ? 'opacity-100' : 'opacity-60'
            }`}
          >
            <MoreHorizontal className="size-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {hasOptions && optionsOpen && !editing ? (
        <div ref={optionsPanelRef} id={optionsId} className={own ? '' : 'pl-10'}>
          {deleting && onDelete ? (
            <MessageDeleteConfirm
              onCancel={() => setOwnAction(null)}
              onDelete={async () => {
                await onDelete(message.id);
                closeOptions();
              }}
            />
          ) : (
            <div className="mt-1 flex flex-wrap justify-end gap-2">
              {canEditOwn ? (
                <button type="button" onClick={() => setOwnAction('edit')} className={quietButton}>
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
              {canManage && !(own && canDeleteOwn) ? (
                <SocialRemoveButton
                  label="message"
                  onRemove={(reason) => onRemove(message.id, reason)}
                />
              ) : null}
            </div>
          )}
        </div>
      ) : null}
    </li>
  );
}
