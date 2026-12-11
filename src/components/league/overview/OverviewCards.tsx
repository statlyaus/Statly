'use client';

import { ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { copyText } from '@/lib/copyText';
import { MIN_LEAGUE_TEAMS } from '@/lib/leagues/leagueCapacity';
import { CategoryBoxScore, MatchupScoreLine } from '@/components/scores/MatchupScore';
import { buttonStyles } from '@/components/ui/controlStyles';
import type { League, LeagueMember } from '@/types/leagues';
import { getTeamInitials, getTeamLogoImageStyle } from '../leagueTabPanelUtils';
import {
  formatLeagueDateTime,
  resultLine,
  toBoxScore,
  type OverviewTarget,
  type RoundSnapshot,
} from './overviewSnapshot';

export function OverviewCard({
  id,
  title,
  subtitle,
  action,
  children,
}: {
  id: string;
  title: string;
  subtitle?: string;
  action?: { label: string; onClick: () => void };
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="overflow-hidden border border-border bg-card">
      <header className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="min-w-0">
          <h2 id={id} className="font-display text-lg font-bold leading-tight text-foreground">
            {title}
          </h2>
          {subtitle ? <p className="text-xs text-muted-foreground">{subtitle}</p> : null}
        </div>
        {action ? (
          <button
            type="button"
            onClick={action.onClick}
            className="-my-2 inline-flex min-h-11 shrink-0 items-center gap-0.5 rounded-md px-2 text-sm font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bar"
          >
            {action.label}
            <ChevronRight aria-hidden="true" className="size-4" />
          </button>
        ) : null}
      </header>
      {children}
    </section>
  );
}

export function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 px-4 py-2.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-semibold text-foreground">{children}</dd>
    </div>
  );
}

// The draft row only covers what a commissioner can act on: the date and the minimum team count.
// Room creation, draft order and the player pool are system concerns that stay in the draft room.
export const MIN_DRAFT_TEAMS = MIN_LEAGUE_TEAMS; // DraftReadinessService's insufficient_members rule

export type DraftBlocker = { code?: string };

export function draftNeedsDate(league: League, blockers: readonly DraftBlocker[]): boolean {
  return (
    !league.draftDate ||
    blockers.some((b) => b.code === 'draft_time_missing' || b.code === 'settings_missing')
  );
}

export function draftNeedsCommissioner(league: League, blockers: readonly DraftBlocker[]): boolean {
  return (
    draftNeedsDate(league, blockers) || blockers.some((b) => b.code === 'insufficient_members')
  );
}

export function SetupChecklist({
  league,
  memberCount,
  draftBlockers,
  noFixturesYet,
  onNavigate,
}: {
  league: League;
  memberCount: number;
  draftBlockers: readonly DraftBlocker[];
  noFixturesYet: boolean;
  onNavigate: (target: OverviewTarget) => void;
}) {
  const [copied, setCopied] = useState(false);
  // Set when neither the Clipboard API nor the legacy copy worked: the link is shown to copy by hand.
  const [manualCopyUrl, setManualCopyUrl] = useState<string | null>(null);
  const manualCopyRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!manualCopyUrl) return;
    manualCopyRef.current?.focus();
    manualCopyRef.current?.select();
  }, [manualCopyUrl]);
  // Read in the browser only: this panel is server-rendered too.
  const [canShare, setCanShare] = useState(false);
  useEffect(() => setCanShare(typeof navigator.share === 'function'), []);
  const inviteUrl = () =>
    `${window.location.origin}/leagues/join?code=${encodeURIComponent(league.code)}`;
  const scheduledFor = draftNeedsDate(league, draftBlockers)
    ? null
    : formatLeagueDateTime(league.draftDate, league.timeZone);
  const needsTeams = draftBlockers.some((b) => b.code === 'insufficient_members');

  async function copyInviteLink() {
    const url = inviteUrl();
    const ok = await copyText(url);
    setCopied(ok);
    setManualCopyUrl(ok ? null : url);
  }

  function shareInvite() {
    // A dismissed share sheet rejects; there is nothing to recover.
    navigator.share({ title: `Join ${league.name} on Statly`, url: inviteUrl() }).catch(() => {});
  }

  const buttonClass = buttonStyles({ className: 'shrink-0' });
  const rowClass = 'flex flex-wrap items-center justify-between gap-3 px-4 py-3';

  return (
    <section
      aria-labelledby="overview-setup-heading"
      className="overflow-hidden border border-border bg-card"
    >
      <header className="border-b border-border px-4 py-3">
        <h2
          id="overview-setup-heading"
          className="font-display text-lg font-bold leading-tight text-foreground"
        >
          Get your league ready
        </h2>
      </header>
      <ul className="divide-y divide-border text-sm">
        <li className={rowClass}>
          <div>
            <p className="font-semibold text-foreground">Invite managers</p>
            <p className="text-muted-foreground">
              {memberCount} of {league.maxTeams} teams · code{' '}
              <code className="font-sans font-semibold text-foreground">{league.code}</code>
            </p>
          </div>
          <div className="flex gap-2">
            {canShare ? (
              <button type="button" onClick={shareInvite} className={buttonClass}>
                Share
              </button>
            ) : null}
            <button type="button" onClick={() => void copyInviteLink()} className={buttonClass}>
              {copied ? 'Copied' : 'Copy invite link'}
            </button>
          </div>
          {manualCopyUrl ? (
            <div className="w-full">
              <label htmlFor="overview-invite-link" className="text-destructive-text">
                Copy failed — select and copy the link
              </label>
              <input
                id="overview-invite-link"
                ref={manualCopyRef}
                type="text"
                readOnly
                value={manualCopyUrl}
                onFocus={(event) => event.currentTarget.select()}
                className="mt-1 min-h-11 w-full rounded-md border border-border bg-card px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-bar"
              />
            </div>
          ) : null}
        </li>
        <li className={rowClass}>
          <div>
            <p className="font-semibold text-foreground">Draft</p>
            <p className="text-muted-foreground">{scheduledFor ?? 'Not scheduled'}</p>
            {needsTeams ? (
              <p className="text-muted-foreground">
                Needs at least {MIN_DRAFT_TEAMS} teams to draft ({memberCount} joined)
              </p>
            ) : null}
          </div>
          {scheduledFor ? (
            <button type="button" onClick={() => onNavigate('draft')} className={buttonClass}>
              Open draft
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('league-settings')}
              className={buttonClass}
            >
              Set draft date
            </button>
          )}
        </li>
        {noFixturesYet && league.fixtureGenerationMode === 'MANUAL' ? (
          <li className={rowClass}>
            <div>
              <p className="font-semibold text-foreground">Fixtures</p>
              <p className="text-muted-foreground">Not generated</p>
            </div>
            <button type="button" onClick={() => onNavigate('matchups')} className={buttonClass}>
              Open match centre
            </button>
          </li>
        ) : null}
      </ul>
      <p role="status" className="sr-only">
        {copied
          ? 'Invite link copied'
          : manualCopyUrl
            ? 'Copy failed — select and copy the link'
            : ''}
      </p>
    </section>
  );
}

export function ThisRoundCard({
  snapshot,
  currentMember,
  timeZone,
  onNavigate,
}: {
  snapshot: RoundSnapshot;
  currentMember?: LeagueMember;
  timeZone?: string;
  onNavigate: (target: OverviewTarget) => void;
}) {
  const { matchup } = snapshot;
  const roundLabel = `Round ${snapshot.round}`;
  const isBye = Boolean(matchup?.byeMember && matchup.byeMember.id === currentMember?.id);
  const viewerIsAway = matchup?.awayMember?.id === currentMember?.id;
  const you = viewerIsAway ? matchup?.awayMember : matchup?.homeMember;
  const opponent = viewerIsAway ? matchup?.homeMember : matchup?.awayMember;

  let statusLine: ReactNode = null;
  if (matchup?.status === 'LIVE') {
    const closes = formatLeagueDateTime(snapshot.roundEndsAt, timeZone);
    statusLine = (
      <>
        <span className="inline-flex items-center gap-1.5 font-bold text-status-live">
          <span aria-hidden="true" className="size-2 rounded-full bg-status-live" />
          Live
        </span>
        {closes ? <span>Closes {closes}</span> : null}
      </>
    );
  } else if (matchup?.status === 'FINAL') {
    statusLine = <span className="font-semibold text-foreground">Final</span>;
  } else if (matchup?.startsAt) {
    statusLine = <span>Starts {formatLeagueDateTime(matchup.startsAt, timeZone)}</span>;
  }

  return (
    <section
      aria-labelledby="overview-round-heading"
      className="overflow-hidden border border-border bg-card"
    >
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-border px-4 py-3">
        <h2
          id="overview-round-heading"
          className="font-display text-lg font-bold leading-tight text-foreground"
        >
          {roundLabel}
        </h2>
        {statusLine ? (
          <p className="flex items-center gap-3 text-xs text-muted-foreground">{statusLine}</p>
        ) : null}
      </header>

      {isBye ? (
        <p className="px-4 py-4 text-sm text-foreground">You have a bye this round.</p>
      ) : matchup && you && opponent ? (
        <div className="px-4 py-4">
          <MatchupScoreLine
            you={{ teamName: you.teamName, logoUrl: you.teamLogoUrl }}
            opponent={{ teamName: opponent.teamName, logoUrl: opponent.teamLogoUrl }}
            yourWins={viewerIsAway ? matchup.awayCategoryWins : matchup.homeCategoryWins}
            opponentWins={viewerIsAway ? matchup.homeCategoryWins : matchup.awayCategoryWins}
            resultLine={resultLine(matchup, viewerIsAway)}
          />
          {matchup.categoryRows.length > 0 ? (
            <div className="mt-4">
              <CategoryBoxScore
                caption={`${roundLabel} box score, ${you.teamName} against ${opponent.teamName}`}
                categories={toBoxScore(matchup, viewerIsAway)}
              />
            </div>
          ) : null}
        </div>
      ) : (
        <p className="px-4 py-4 text-sm text-muted-foreground">
          No fixture for your team this round yet.
        </p>
      )}

      <div className="grid grid-cols-2 border-t border-border bg-muted text-sm font-semibold">
        <button
          type="button"
          onClick={() => onNavigate('matchups')}
          className="min-h-11 px-4 text-foreground hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-bar"
        >
          Match centre
        </button>
        <button
          type="button"
          onClick={() => onNavigate('lineup')}
          className="min-h-11 border-l border-border px-4 text-foreground hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-bar"
        >
          Set lineup
        </button>
      </div>
    </section>
  );
}

export function LeagueTeamMark({
  teamName,
  logoUrl,
  member,
}: {
  teamName: string;
  logoUrl: string | null;
  member?: LeagueMember;
}) {
  return (
    <span
      className={`flex size-8 shrink-0 items-center justify-center overflow-hidden rounded font-display text-xs font-bold leading-none ${
        logoUrl ? 'bg-muted' : 'bg-brand-bar text-brand-bar-foreground'
      }`}
    >
      {logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={logoUrl}
          alt={`${teamName} symbol`}
          referrerPolicy="no-referrer"
          style={member ? getTeamLogoImageStyle(member) : undefined}
          className="h-full w-full object-cover"
        />
      ) : (
        <span aria-hidden="true">{getTeamInitials(teamName)}</span>
      )}
    </span>
  );
}
