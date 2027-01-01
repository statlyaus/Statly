'use client';

import { Pencil, RotateCcw, Trash2 } from 'lucide-react';
import { useState } from 'react';

import { mentionsToText, textToMentions } from '@/lib/socialMentions';
import { SOCIAL_MESSAGE_MAX_LENGTH, type SocialMention } from '@/types/social';

import { chatBubble, chatText } from './chatBubbleStyles';
import { destructiveQuietButton, quietButton } from './chatButtonStyles';
import { MessageEditForm } from './OwnMessageControls';
import SafeSocialText from './SafeSocialText';
import type { UnsentMessage } from './useUnsentMessages';

/** The coach's own message before the server has it: on its way, or not sent and why. */
export default function UnsentMessageRow({
  message,
  mentions = [],
  continuation,
  onRetry,
  onDiscard,
}: {
  message: UnsentMessage;
  mentions?: readonly SocialMention[];
  continuation: boolean;
  onRetry: (message: UnsentMessage, content?: string) => void;
  onDiscard: (message: UnsentMessage) => void;
}): React.JSX.Element {
  const [editing, setEditing] = useState(false);
  const failed = message.status === 'failed';
  return (
    <li className={continuation ? 'mt-1' : 'mt-5 first:mt-0'}>
      <div className="flex flex-row-reverse">
        <article
          aria-label={failed ? 'Your message, not sent' : 'Your message, sending'}
          className={`${chatBubble(
            true,
            continuation,
            editing
              ? 'border border-border bg-card'
              : failed
                ? 'border border-destructive bg-card'
                : undefined
          )} ${editing ? 'flex-1' : 'max-w-[min(82%,34rem)]'}`}
        >
          {editing ? (
            <MessageEditForm
              initialContent={mentionsToText(message.content, mentions)}
              maxLength={SOCIAL_MESSAGE_MAX_LENGTH}
              onCancel={() => setEditing(false)}
              onSave={async (content) => {
                setEditing(false);
                onRetry(message, textToMentions(content, mentions));
              }}
            />
          ) : (
            <SafeSocialText
              value={message.content}
              mentions={mentions}
              className={chatText(!failed)}
            />
          )}
        </article>
      </div>
      {failed ? (
        <>
          <p role="alert" className="mt-1 text-right text-xs font-medium text-destructive-text">
            Not sent. {message.error}
          </p>
          {editing ? null : (
            <div className="mt-1 flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => onRetry(message)} className={quietButton}>
                <RotateCcw className="size-3.5" aria-hidden="true" />
                Try again
              </button>
              <button type="button" onClick={() => setEditing(true)} className={quietButton}>
                <Pencil className="size-3.5" aria-hidden="true" />
                Edit
              </button>
              <button
                type="button"
                onClick={() => onDiscard(message)}
                className={destructiveQuietButton}
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
                Discard
              </button>
            </div>
          )}
        </>
      ) : (
        <p className="mt-0.5 text-right text-[0.6875rem] text-muted-foreground">Sending…</p>
      )}
    </li>
  );
}
