'use client';

import { useState } from 'react';

import { buttonStyles } from '@/components/ui/controlStyles';
import { copyText } from '@/lib/copyText';
import { buildDraftReminder, buildLineupLockReminder } from '@/lib/leagues/groupChatReminder';
import type { League } from '@/types/leagues';

import { OverviewCard } from './OverviewCards';
import type { LineupLock } from './overviewSnapshot';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** The commissioner's next message for the group chat: draft night, then each round's lineup lock. */
export function GroupChatReminderCard({
  id = 'overview-reminder-heading',
  league,
  draftCanStart,
  nextLineupLock,
}: {
  id?: string;
  league: League;
  /** False while the draft lacks a date or enough teams: nobody can queue players for it yet. */
  draftCanStart: boolean;
  nextLineupLock: LineupLock | null;
}): React.JSX.Element | null {
  const [now] = useState(() => Date.now());
  // The message that was copied, so the button goes back once the reminder changes.
  const [outcome, setOutcome] = useState<{ message: string; copied: boolean } | null>(null);

  const message = nextReminder(league, draftCanStart, nextLineupLock, now);
  if (!message) return null;

  const current = outcome?.message === message ? outcome : null;
  const copy = async () => setOutcome({ message, copied: await copyText(message) });

  return (
    <OverviewCard id={id} title="Group chat reminder">
      <div className="flex flex-col items-start gap-3 px-4 py-3 text-sm">
        <p className="w-full select-all whitespace-pre-line break-words text-foreground">
          {message}
        </p>
        <button
          type="button"
          onClick={() => void copy()}
          className={buttonStyles({ variant: 'outline' })}
        >
          {current?.copied ? 'Reminder copied' : 'Copy reminder'}
        </button>
        <p aria-live="polite" className="sr-only">
          {current?.copied ? 'Reminder copied' : ''}
        </p>
        {current?.copied === false ? (
          <p role="alert" className="text-destructive-text">
            Copy failed. Select the message and copy it.
          </p>
        ) : null}
      </div>
    </OverviewCard>
  );
}

function nextReminder(
  league: League,
  draftCanStart: boolean,
  lock: LineupLock | null,
  now: number
): string | null {
  const draftStatus = league.draftReadiness?.status;
  if (draftStatus === 'completed') {
    const at = lock ? new Date(lock.at) : null;
    if (!lock || !at || !(at.getTime() > now && at.getTime() - now <= WEEK_MS)) return null;
    return buildLineupLockReminder(league, { ...lock, at });
  }
  const startsAt = league.draftDate ? new Date(league.draftDate) : null;
  if (!draftCanStart || draftStatus === 'live' || !startsAt || !(startsAt.getTime() > now))
    return null;
  return buildDraftReminder(league, startsAt);
}
