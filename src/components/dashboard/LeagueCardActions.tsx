'use client';

import type React from 'react';
import { useEffect, useState } from 'react';

import Link from 'next/link';

import { lineupHref } from '@/components/league/roundChoice';
import { focusInset } from '@/components/ui/controlStyles';
import { copyText } from '@/lib/copyText';
import { leagueJoinUrl } from '@/lib/statlyOrigins';
import type { ManagerHomeLeague } from '@/server/dashboard/managerHome';

import { formatCountdown } from './dashboardModel';

const actionStyles = `flex min-h-12 flex-1 items-center justify-center gap-2 px-2 text-center font-display text-sm font-semibold text-primary hover:bg-muted ${focusInset}`;

function Actions({ league, children }: { league: ManagerHomeLeague; children: React.ReactNode }) {
  return (
    <nav
      aria-label={`${league.leagueName} shortcuts`}
      className="flex divide-x divide-border border-t border-border"
    >
      {children}
    </nav>
  );
}

export function SeasonActions({ league }: { league: ManagerHomeLeague }) {
  const base = `/leagues/${encodeURIComponent(league.leagueId)}`;
  const { lineup } = league;
  return (
    <Actions league={league}>
      {/* The spots counted here are the next round's, so the link opens that round. */}
      <Link
        href={lineup ? lineupHref(league.leagueId, lineup.round) : `${base}?tab=lineup`}
        className={actionStyles}
      >
        Lineup
        {lineup ? (
          <span className="font-normal tabular-nums text-muted-foreground">
            {lineup.filled}/{lineup.required}
          </span>
        ) : null}
      </Link>
      {league.matchup ? (
        <Link href={`${base}?tab=matchups`} className={actionStyles}>
          Matchup
        </Link>
      ) : (
        <Link href={`${base}?tab=standings`} className={actionStyles}>
          Ladder
        </Link>
      )}
    </Actions>
  );
}

export function DraftActions({ league, now }: { league: ManagerHomeLeague; now: Date }) {
  // An object, so pressing the button again starts the three seconds over.
  const [copy, setCopy] = useState<{ status: 'idle' | 'copied' | 'error' }>({ status: 'idle' });
  useEffect(() => {
    if (copy.status === 'idle') return;
    const timer = window.setTimeout(() => setCopy({ status: 'idle' }), 3000);
    return () => window.clearTimeout(timer);
  }, [copy]);

  const { status, inviteCode, leagueId } = league;
  const draftId = 'draftId' in status ? status.draftId : null;
  const startsAt = status.kind === 'draft_scheduled' ? status.startsAt : null;
  // Without a draft there is no room to open, so the link goes to where the draft is set up.
  const needsDraftDate =
    !draftId && league.role === 'commissioner' && !formatCountdown(startsAt, now);
  const invites =
    status.kind === 'draft_scheduled' && inviteCode && league.memberCount < league.maxTeams;

  return (
    <>
      <p
        role="status"
        className={
          copy.status === 'error'
            ? 'px-5 pb-3 text-center text-xs text-destructive-text'
            : 'sr-only'
        }
      >
        {copy.status === 'copied'
          ? 'Invite link copied to clipboard.'
          : copy.status === 'error'
            ? 'Could not copy invite link. Open Teams to copy it manually.'
            : ''}
      </p>
      <Actions league={league}>
        {invites ? (
          <button
            type="button"
            onClick={() =>
              void copyText(leagueJoinUrl(inviteCode)).then((copied) =>
                setCopy({ status: copied ? 'copied' : 'error' })
              )
            }
            className={actionStyles}
          >
            {copy.status === 'copied' ? 'Link copied' : 'Invite'}
          </button>
        ) : status.kind === 'draft_live' ? null : (
          <Link
            href={`/drafts/practice?leagueId=${encodeURIComponent(leagueId)}`}
            className={actionStyles}
          >
            Practice draft
          </Link>
        )}
        <Link
          href={
            draftId
              ? `/drafts/${encodeURIComponent(draftId)}`
              : `/leagues/${encodeURIComponent(leagueId)}?tab=draft`
          }
          className={actionStyles}
        >
          {draftId ? 'Draft room' : needsDraftDate ? 'Set draft date' : 'Draft details'}
        </Link>
      </Actions>
    </>
  );
}
