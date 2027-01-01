'use client';

import { UserX } from 'lucide-react';
import { useState } from 'react';

import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import { focusOutline } from '@/components/ui/controlStyles';
import type { SocialAuthor } from '@/types/social';

/** Asks first, then blocks a coach. What they wrote leaves the screen, and this button with it. */
export default function SocialBlockButton({
  coach,
  onBlock,
}: {
  /** The coach to block. Nothing is shown for one who can no longer be named in this league. */
  coach: SocialAuthor | null;
  onBlock: (coach: SocialAuthor) => Promise<void>;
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
    <span className="relative inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={submitting}
        aria-haspopup="dialog"
        onClick={() => void handleBlock(coach)}
        className={`inline-flex min-h-8 items-center max-md:min-h-11 gap-1 rounded-cut px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground active:bg-accent ${focusOutline} disabled:opacity-60`}
      >
        <UserX className="size-3.5" aria-hidden="true" />
        {submitting ? 'Blocking…' : 'Block'}
        <span className="sr-only"> {name}</span>
      </button>
      {error ? (
        <span role="alert" className="text-xs font-medium text-destructive-text">
          {error}
        </span>
      ) : null}
      {dialog}
    </span>
  );
}
