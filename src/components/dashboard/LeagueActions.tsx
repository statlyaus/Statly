'use client';

import { useEffect, useState } from 'react';

import Link from 'next/link';

import { lineupHref } from '@/components/league/roundChoice';
import { buttonStyles, focusOutline } from '@/components/ui/controlStyles';
import { copyText } from '@/lib/copyText';
import { leagueJoinUrl } from '@/lib/statlyOrigins';
import { cn } from '@/lib/utils';
import type { ManagerHomeLeague } from '@/server/dashboard/managerHome';

import { formatCountdown, plural } from './dashboardModel';

const jobStyles = `inline-flex items-center rounded-cut text-left text-sm font-bold leading-5 text-primary min-h-6 underline-offset-4 hover:underline max-lg:min-h-11 ${focusOutline}`;

/** Copies the league's invite link, and says whether it did. */
function InviteButton({ inviteCode }: { inviteCode: string }) {
  // An object, so pressing the button again starts the three seconds over.
  const [copy, setCopy] = useState<{ status: 'idle' | 'copied' | 'error' }>({ status: 'idle' });
  useEffect(() => {
    if (copy.status === 'idle') return;
    const timer = window.setTimeout(() => setCopy({ status: 'idle' }), 3000);
    return () => window.clearTimeout(timer);
  }, [copy]);

  return (
    <>
      <button
        type="button"
        onClick={() =>
          void copyText(leagueJoinUrl(inviteCode)).then((copied) =>
            setCopy({ status: copied ? 'copied' : 'error' })
          )
        }
        className={cn(jobStyles, 'cursor-pointer')}
      >
        {copy.status === 'copied' ? 'Link copied' : 'Invite'}
      </button>
      <span
        role="status"
        className={
          copy.status === 'error'
            ? 'max-w-40 text-right text-xs text-destructive-text lg:text-left'
            : 'sr-only'
        }
      >
        {copy.status === 'copied'
          ? 'Invite link copied to clipboard.'
          : copy.status === 'error'
            ? 'Could not copy invite link. Open Teams to copy it manually.'
            : ''}
      </span>
    </>
  );
}

/** What is waiting on you in this league, under its name. */
export function LeagueJobs({ league }: { league: ManagerHomeLeague }) {
  const { status, inviteCode, leagueId, tradeOffersAwaitingYou, pendingWaiverClaims } = league;
  const base = `/leagues/${encodeURIComponent(leagueId)}`;
  const waiting = status.kind === 'draft_scheduled';
  const invites = waiting && inviteCode && league.memberCount < league.maxTeams;
  return (
    <div className="flex shrink-0 flex-col items-end max-lg:-mt-2.5 lg:mt-1.5 lg:items-start">
      {tradeOffersAwaitingYou.count > 0 ? (
        <Link href={`${base}?tab=trades`} className={jobStyles}>
          {plural(tradeOffersAwaitingYou.count, 'trade offer', 'trade offers')}
        </Link>
      ) : null}
      {pendingWaiverClaims > 0 ? (
        <Link href={`${base}?tab=waivers`} className={jobStyles}>
          {plural(pendingWaiverClaims, 'waiver claim', 'waiver claims')}
        </Link>
      ) : null}
      {invites ? <InviteButton inviteCode={inviteCode} /> : null}
      {waiting || status.kind === 'draft_paused' ? (
        <Link
          href={`/drafts/practice?leagueId=${encodeURIComponent(leagueId)}`}
          className={jobStyles}
        >
          Practice draft
        </Link>
      ) : null}
    </div>
  );
}

/** The row's one button: the draft before the season, your lineup during it, the ladder after it. */
function mainAction(league: ManagerHomeLeague, now: Date) {
  const { status, lineup, leagueId, role } = league;
  const base = `/leagues/${encodeURIComponent(leagueId)}`;
  if (status.kind.startsWith('draft_')) {
    const draftId = 'draftId' in status ? status.draftId : null;
    if (draftId) {
      return { label: 'Draft room', href: `/drafts/${encodeURIComponent(draftId)}`, primary: true };
    }
    // Without a draft there is no room to open, so the link goes to where the draft is set up.
    const startsAt = status.kind === 'draft_scheduled' ? status.startsAt : null;
    const needsDate = role === 'commissioner' && !formatCountdown(startsAt, now);
    return {
      label: needsDate ? 'Set draft date' : 'Draft details',
      href: `${base}?tab=draft`,
      primary: needsDate,
    };
  }
  if (lineup) {
    const short = lineup.filled < lineup.required;
    return {
      label: `${short ? 'Set lineup' : 'Lineup'} ${lineup.filled}/${lineup.required}`,
      // The spots counted are the next round's, so the link opens that round.
      href: lineupHref(leagueId, lineup.round),
      primary: short,
    };
  }
  return status.kind === 'season_complete'
    ? { label: 'Ladder', href: `${base}?tab=standings`, primary: false }
    : { label: 'Lineup', href: `${base}?tab=lineup`, primary: false };
}

export function LeagueMainAction({
  league,
  now,
  className,
}: {
  league: ManagerHomeLeague;
  now: Date;
  className?: string;
}) {
  const { label, href, primary } = mainAction(league, now);
  return (
    <Link
      href={href}
      className={cn(
        buttonStyles({ variant: primary ? 'primary' : 'outline' }),
        'whitespace-nowrap px-3 tabular-nums',
        className
      )}
    >
      {label}
    </Link>
  );
}
