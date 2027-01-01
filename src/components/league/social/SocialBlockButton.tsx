'use client';

import { UserX } from 'lucide-react';
import { useState } from 'react';

import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import { cn } from '@/lib/utils';
import type { SocialAuthor } from '@/types/social';

import { menuItem, quietButton } from './chatButtonStyles';

/** Asks first, then blocks a coach. What they wrote leaves the screen, and this button with it. */
export default function SocialBlockButton({
  coach,
  onBlock,
  menu = false,
}: {
  /** The coach to block. Nothing is shown for one who can no longer be named in this league. */
  coach: SocialAuthor | null;
  onBlock: (coach: SocialAuthor) => Promise<void>;
  /** One line of a menu, rather than a quiet button in a row. */
  menu?: boolean;
}): React.JSX.Element | null {
  const { confirm, dialog } = useConfirmDialog();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!coach?.memberId) return null;
  const name = coach.teamName || coach.displayName;

  async function handleBlock(target: SocialAuthor): Promise<void> {
    setError(null);
    const confirmed = await confirm({
      title: `Block ${name}?`,
      description:
        'You will not see what they write in any league, and neither of you can send the other a direct message. They are not told. You can unblock them on your account page.',
      confirmLabel: 'Block coach',
      tone: 'danger',
    });
    if (!confirmed) return;
    setSubmitting(true);
    try {
      await onBlock(target);
    } catch (blockError) {
      setError(
        `${name} was not blocked. ${blockError instanceof Error ? blockError.message : 'Try again.'}`
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <span className={cn('relative flex-wrap items-center gap-2', menu ? 'flex' : 'inline-flex')}>
      <button
        type="button"
        disabled={submitting}
        aria-haspopup="dialog"
        onClick={() => void handleBlock(coach)}
        className={menu ? menuItem : cn(quietButton, 'disabled:opacity-60')}
      >
        <UserX className={menu ? 'size-4' : 'size-3.5'} aria-hidden="true" />
        {submitting ? 'Blocking…' : 'Block'}
        <span className="sr-only"> {name}</span>
      </button>
      {error ? (
        <span
          role="alert"
          className={cn('text-xs font-medium text-destructive-text', menu && 'px-3 pb-2')}
        >
          {error}
        </span>
      ) : null}
      {dialog}
    </span>
  );
}
