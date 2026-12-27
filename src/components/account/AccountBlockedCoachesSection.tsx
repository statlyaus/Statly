'use client';

import { useCallback, useEffect, useRef, useState, type ReactElement } from 'react';

import { alertStyles, buttonStyles } from '@/components/ui/controlStyles';
import { REQUEST_FAILED_MESSAGE } from '@/lib/api';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import { cn } from '@/lib/utils';
import type { BlockedCoach } from '@/types/social';

const BLOCKS_URL = '/api/account/blocks';

async function readError(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as {
    error?: { message?: string };
  } | null;
  return body?.error?.message ?? REQUEST_FAILED_MESSAGE;
}

/** The coaches this account has blocked, each with a way to unblock them. */
export function AccountBlockedCoachesSection(): ReactElement {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [blocks, setBlocks] = useState<BlockedCoach[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [unblockingId, setUnblockingId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const response = await authenticatedFetch(BLOCKS_URL, { cache: 'no-store' });
      const body = (await response.json()) as { data?: { blocks?: BlockedCoach[] } };
      if (!response.ok || !body.data?.blocks) throw new Error('Blocked coaches could not load');
      setBlocks(body.data.blocks);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function unblock(coach: BlockedCoach): Promise<void> {
    setUnblockingId(coach.id);
    setMessage(null);
    try {
      const response = await authenticatedFetch(`${BLOCKS_URL}/${encodeURIComponent(coach.id)}`, {
        method: 'DELETE',
      });
      // Not found means another tab got there first, which is what was asked for.
      if (!response.ok && response.status !== 404) throw new Error(await readError(response));
      setBlocks((current) => current?.filter((other) => other.id !== coach.id) ?? null);
      setMessage({ tone: 'info', text: `${coach.displayName} is unblocked.` });
      // The button that was pressed has gone from the page.
      headingRef.current?.focus();
    } catch (error) {
      setMessage({
        tone: 'error',
        text: `${coach.displayName} is still blocked. ${error instanceof Error ? error.message : REQUEST_FAILED_MESSAGE}`,
      });
    } finally {
      setUnblockingId(null);
    }
  }

  return (
    <section
      id="blocked-coaches"
      aria-labelledby="account-blocked-heading"
      className="ground-white border border-border bg-card p-4 sm:p-6"
    >
      <h2
        id="account-blocked-heading"
        ref={headingRef}
        tabIndex={-1}
        className="heading-card text-foreground outline-none"
      >
        Blocked coaches
      </h2>
      <p className="mt-2 text-sm text-muted-foreground">
        You do not see what these coaches write in any league, and neither of you can send the other
        a direct message. To block a coach, choose Block on one of their messages or posts.
      </p>

      {message ? (
        <div
          role={message.tone === 'error' ? 'alert' : 'status'}
          className={cn('mt-4 p-3 text-sm font-medium', alertStyles({ tone: message.tone }))}
        >
          {message.text}
        </div>
      ) : null}

      {failed ? (
        <div className={cn('mt-4 p-3 text-sm', alertStyles({ tone: 'error' }))}>
          <p role="alert">Your blocked coaches could not load. They are still blocked.</p>
          <button
            type="button"
            onClick={() => void load()}
            className={buttonStyles({ size: 'sm', className: 'mt-3' })}
          >
            Try again
          </button>
        </div>
      ) : blocks === null ? (
        <p role="status" className="mt-4 text-sm text-muted-foreground">
          Loading blocked coaches…
        </p>
      ) : blocks.length === 0 ? (
        <p className="mt-4 text-sm text-foreground">You have not blocked anyone.</p>
      ) : (
        <ul className="mt-4 divide-y divide-border border-y border-border">
          {blocks.map((coach) => (
            <li key={coach.id} className="flex items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="break-words text-sm font-semibold text-foreground">
                  {coach.displayName}
                </p>
                {coach.teamNames.length > 0 ? (
                  <p className="break-words text-xs text-muted-foreground">
                    {coach.teamNames.join(', ')}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                disabled={unblockingId !== null}
                onClick={() => void unblock(coach)}
                className={buttonStyles({ size: 'sm', className: 'shrink-0' })}
              >
                {unblockingId === coach.id ? 'Unblocking…' : 'Unblock'}
                <span className="sr-only"> {coach.displayName}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
