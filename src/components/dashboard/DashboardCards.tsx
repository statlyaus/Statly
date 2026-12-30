'use client';

import type React from 'react';
import { useEffect, useState } from 'react';

import Link from 'next/link';
import { ChevronRight, Copy, Check } from 'lucide-react';

import {
  CategoryBoxScore,
  MatchupScoreLine,
  resultStyle,
  TeamMark,
} from '@/components/scores/MatchupScore';
import { lineupHref } from '@/components/league/roundChoice';
import { DisclosureChevron } from '@/components/ui/Disclosure';
import { badgeStyles, buttonStyles, focusInset, focusOutline } from '@/components/ui/controlStyles';
import { copyText } from '@/lib/copyText';
import { formatPickDuration } from '@/lib/draftSettings';
import { formatLeagueTime } from '@/lib/leagueTime';
import { leagueJoinUrl } from '@/lib/statlyOrigins';
import type {
  CategoryResult,
  FormResult,
  ManagerHomeLeague,
  ManagerHomeMatchup,
} from '@/server/dashboard/managerHome';

import {
  closestCategories,
  formatCountdown,
  formatDraftType,
  formatScoringMode,
  leagueStatusLabel,
  matchupResultLine,
  ordinal,
  plural,
  type NeedsYouItem,
} from './dashboardModel';

// The rows, shortcuts and footers here fill their card edge to edge inside `overflow-hidden`, so a
// ring outside them was cut off and spilled onto the next shortcut: it sits inside instead.
export const focusRing = focusInset;

const formToResult: Record<FormResult, CategoryResult> = { W: 'won', L: 'lost', D: 'drawn' };

export function FormGuide({ form }: { form: FormResult[] }) {
  if (form.length === 0) return null;
  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      <span>Form</span>
      <ol className="flex gap-1" aria-label="Last results, most recent first">
        {form.map((result, index) => {
          const style = resultStyle[formToResult[result]];
          return (
            <li
              key={index}
              className={`flex size-5 items-center justify-center rounded-sm text-xs font-bold ${style.className}`}
            >
              <span aria-hidden="true">{style.letter}</span>
              <span className="sr-only">{style.label}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function LiveLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase text-status-live">
      <span className="size-1.5 rounded-full bg-status-live" aria-hidden="true" />
      {children}
    </span>
  );
}

export function Scorecard({
  league,
  matchup,
}: {
  league: ManagerHomeLeague;
  matchup: ManagerHomeMatchup;
}) {
  const timing =
    matchup.status === 'live' && matchup.endsAt
      ? `Closes ${formatLeagueTime(matchup.endsAt, league.timeZone)}`
      : matchup.status === 'scheduled' && matchup.startsAt
        ? `Starts ${formatLeagueTime(matchup.startsAt, league.timeZone)}`
        : null;
  const opponentName = matchup.opponent?.teamName ?? 'Bye';

  return (
    <div className="border-t border-border px-4 py-4 sm:px-5">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
          {matchup.roundLabel}
          {matchup.status === 'live' ? <LiveLabel>Live</LiveLabel> : null}
          {matchup.status === 'final' ? (
            <span className="text-xs font-bold uppercase text-muted-foreground">Final</span>
          ) : null}
        </p>
        {timing ? <p className="text-xs text-muted-foreground">{timing}</p> : null}
      </div>

      <div className="mt-3">
        {matchup.opponent ? (
          <MatchupScoreLine
            you={{
              teamName: league.teamName,
              logoUrl: league.logoUrl,
              logoFraming: league.logoFraming,
            }}
            opponent={matchup.opponent}
            yourWins={matchup.yourCategoryWins}
            opponentWins={matchup.opponentCategoryWins}
            resultLine={matchupResultLine(matchup)}
            scored={!matchup.scoreUnavailable}
            stackOnPhones
          />
        ) : (
          <p className="text-sm text-muted-foreground">Bye this round.</p>
        )}
      </div>

      <div className="mt-4">
        <CategoryBoxScore
          caption={`${matchup.roundLabel} category box score, ${league.teamName} against ${opponentName}`}
          categories={matchup.categories}
          bothForfeited={matchup.forfeit === 'both'}
        />
      </div>

      {(() => {
        const swingCats = closestCategories(matchup);
        if (swingCats.length === 0) return null;
        return (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
              <span className="font-semibold text-foreground">Closest categories</span>
              {swingCats.map((cat) => (
                <span key={cat.key} className="inline-flex items-center gap-1 tabular-nums">
                  <abbr title={cat.label} className="font-semibold text-foreground no-underline">
                    {cat.shortLabel}
                  </abbr>
                  <span
                    className={
                      cat.result === 'drawn'
                        ? 'font-semibold text-warning-text'
                        : 'text-muted-foreground'
                    }
                  >
                    ({cat.marginText})
                  </span>
                </span>
              ))}
            </div>
            <Link
              href={`/leagues/${encodeURIComponent(league.leagueId)}?tab=waivers`}
              className={`font-semibold text-primary hover:underline max-md:inline-flex max-md:min-h-11 max-md:items-center ${focusOutline}`}
            >
              Waiver wire
            </Link>
          </div>
        );
      })()}
    </div>
  );
}

export function DraftBody({ league, now }: { league: ManagerHomeLeague; now: Date }) {
  const { status } = league;
  // An object, so pressing the button again starts the three seconds over.
  const [copy, setCopy] = useState<{ status: 'idle' | 'copied' | 'error' }>({ status: 'idle' });

  useEffect(() => {
    if (copy.status === 'idle') return;
    const timer = window.setTimeout(() => setCopy({ status: 'idle' }), 3000);
    return () => window.clearTimeout(timer);
  }, [copy]);

  if (status.kind === 'draft_live') {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-4 sm:px-5">
        <div>
          <LiveLabel>Draft live</LiveLabel>
          <p className="mt-1 font-display text-2xl font-bold tabular-nums leading-none text-foreground">
            Pick {status.currentPick}
            <span className="ml-1.5 text-base font-semibold text-muted-foreground">
              of {status.totalPicks}
            </span>
          </p>
        </div>
        <Link
          href={`/drafts/${encodeURIComponent(status.draftId)}`}
          className={buttonStyles({ variant: 'primary' })}
        >
          Enter draft room
        </Link>
      </div>
    );
  }

  const countdown =
    status.kind === 'draft_scheduled' ? formatCountdown(status.startsAt, now) : null;
  const fillPercent =
    league.maxTeams > 0
      ? Math.min(100, Math.round((league.memberCount / league.maxTeams) * 100))
      : 0;
  const spotsOpen = Math.max(0, league.maxTeams - league.memberCount);
  // Without a draft there is no room to open, so the button goes to where the draft is set up.
  const draftId =
    status.kind === 'draft_scheduled' || status.kind === 'draft_paused' ? status.draftId : null;
  const needsDraftDate =
    status.kind === 'draft_scheduled' &&
    league.role === 'commissioner' &&
    (!status.startsAt || new Date(status.startsAt) <= now);
  const draftAction = draftId
    ? {
        href: `/drafts/${encodeURIComponent(draftId)}`,
        label: status.kind === 'draft_paused' ? 'Open draft room' : 'Open draft lobby',
      }
    : {
        href: `/leagues/${encodeURIComponent(league.leagueId)}?tab=draft`,
        label: needsDraftDate ? 'Set draft date' : 'View draft details',
      };
  const categories = league.categories ?? [];
  const members = league.members ?? [];
  const visibleMembers = members.slice(0, 6);
  const settings = league.draftSettings;

  const handleCopyInvite = async () => {
    if (!league.inviteCode) return;
    const copied = await copyText(leagueJoinUrl(league.inviteCode));
    setCopy({ status: copied ? 'copied' : 'error' });
  };

  return (
    <div className="divide-y divide-border border-t border-border">
      {/* Draft timing, countdown & quick actions */}
      <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-5">
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-semibold text-foreground">
            {leagueStatusLabel(status, league.timeZone, now)}
          </p>
          {countdown ? (
            <p className="font-display text-2xl font-bold tabular-nums leading-none text-primary">
              {countdown}
              <span className="ml-2 font-sans text-xs font-medium text-muted-foreground">
                until draft
              </span>
            </p>
          ) : null}
          <p className="text-xs text-muted-foreground">
            {league.yourDraftSlot ? `Pick ${league.yourDraftSlot}` : 'Draft order pending'}
            {settings ? (
              <>
                {' · '}
                {formatDraftType(settings.draftType)}
                {' · '}
                {formatPickDuration(settings.pickSeconds)} timer
                {' · '}
                {settings.rosterSize} roster spots
                {' · '}
                {formatScoringMode(settings.scoringMode)}
              </>
            ) : null}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link href={draftAction.href} className={buttonStyles({ variant: 'primary' })}>
            {draftAction.label}
          </Link>
          <Link
            href={`/drafts/practice?leagueId=${encodeURIComponent(league.leagueId)}`}
            className={buttonStyles()}
          >
            Practice draft
          </Link>
        </div>
      </div>

      {/* League fill progress & joined managers */}
      <div className="space-y-3 px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold text-foreground">
              {plural(league.memberCount, 'team', 'teams')} of {league.maxTeams} joined
            </p>
            {spotsOpen > 0 ? (
              <p className="text-xs text-muted-foreground">
                {league.inviteCode
                  ? `${plural(spotsOpen, 'spot', 'spots')} left to fill before draft night`
                  : 'No more teams can join'}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">All spots filled and ready to draft</p>
            )}
          </div>
          {spotsOpen > 0 && league.inviteCode ? (
            <div className="flex flex-col items-end gap-1">
              <button
                type="button"
                onClick={() => void handleCopyInvite()}
                className={buttonStyles()}
              >
                {copy.status === 'copied' ? (
                  <Check className="size-4" aria-hidden="true" />
                ) : (
                  <Copy className="size-4" aria-hidden="true" />
                )}
                {copy.status === 'copied' ? 'Invite link copied' : 'Copy invite link'}
              </button>
              <span
                role="status"
                aria-live="polite"
                className={copy.status === 'error' ? 'text-xs text-destructive-text' : 'sr-only'}
              >
                {copy.status === 'copied'
                  ? 'Invite link copied to clipboard.'
                  : copy.status === 'error'
                    ? 'Could not copy invite link. Open Teams to copy it manually.'
                    : ''}
              </span>
            </div>
          ) : null}
        </div>

        <div
          role="progressbar"
          aria-label="League fill progress"
          aria-valuenow={league.memberCount}
          aria-valuemin={0}
          aria-valuemax={league.maxTeams}
          className="h-2 w-full overflow-hidden bg-muted"
        >
          <div className="h-full bg-primary" style={{ width: `${fillPercent}%` }} />
        </div>

        {visibleMembers.length > 0 ? (
          <div>
            <ul aria-label="Joined teams" className="divide-y divide-border border-t border-border">
              {visibleMembers.map((member, index) => (
                <li
                  key={`${member.teamName}-${index}`}
                  className="flex items-center justify-between gap-2 py-2 text-sm"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <TeamMark
                      teamName={member.teamName}
                      logoUrl={member.logoUrl}
                      logoFraming={member.logoFraming}
                      size="sm"
                    />
                    <span className="truncate font-medium text-foreground max-md:whitespace-normal max-md:break-words">
                      {member.teamName}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    {member.draftSlot ? (
                      <span className="text-xs tabular-nums text-muted-foreground">
                        Pick {member.draftSlot}
                      </span>
                    ) : null}
                    {member.isYou ? (
                      <span className={badgeStyles({ tone: 'warning', size: 'xs' })}>You</span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
            {members.length > visibleMembers.length ? (
              <div className="border-t border-border pt-2">
                <Link
                  href={`/leagues/${encodeURIComponent(league.leagueId)}?tab=teams`}
                  className={`inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline ${focusOutline}`}
                >
                  View all {members.length} teams
                </Link>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Scoring categories preview */}
      {categories.length > 0 ? (
        <div className="px-4 py-3 sm:px-5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs">
            <span className="font-semibold text-foreground">{categories.length} categories</span>
            {categories.map((category) => (
              <span key={category.key} className={badgeStyles({ tone: 'neutral', size: 'xs' })}>
                <abbr title={category.label} className="no-underline">
                  {category.shortLabel}
                </abbr>
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function TeamCard({ league, now }: { league: ManagerHomeLeague; now: Date }) {
  const base = `/leagues/${encodeURIComponent(league.leagueId)}`;
  const inSeason = !league.status.kind.startsWith('draft_');
  const links = inSeason
    ? [
        { label: 'Match centre', href: `${base}?tab=matchups` },
        {
          label: 'Lineup',
          // The spots counted on this link are the next round's, so it opens that round.
          href: league.lineup
            ? lineupHref(league.leagueId, league.lineup.round)
            : `${base}?tab=lineup`,
        },
        { label: 'Ladder', href: `${base}?tab=standings` },
        { label: 'Trades', href: `${base}?tab=trades` },
      ]
    : [
        { label: 'League', href: base },
        { label: 'Players', href: `${base}?tab=players` },
        { label: 'Draft', href: `${base}?tab=draft` },
        { label: 'Teams', href: `${base}?tab=teams` },
      ];

  // Cards side by side stretch to one height, with the shortcuts pinned to the bottom, so the two
  // shortcut bars in a row line up (Apple, Lockups: one size in a row).
  return (
    <article
      className="flex h-full flex-col overflow-hidden border border-border bg-card"
      aria-labelledby={`team-${league.leagueId}`}
    >
      <header className="flex items-center gap-3 px-4 py-3 sm:px-5">
        <TeamMark
          teamName={league.teamName}
          logoUrl={league.logoUrl}
          logoFraming={league.logoFraming}
        />
        <div className="min-w-0 flex-1">
          <h3 id={`team-${league.leagueId}`} className="heading-card text-foreground">
            {/* The link truncates, not the heading, so the heading cannot cut off its focus ring. On
                phones it wraps, and its padding makes a full-size target without moving anything. */}
            <Link
              href={base}
              className={`inline-block max-w-full truncate align-top hover:underline max-md:-my-3 max-md:whitespace-normal max-md:break-words max-md:py-3 ${focusOutline}`}
            >
              {league.teamName}
            </Link>
          </h3>
          <p className="truncate text-sm text-muted-foreground max-md:whitespace-normal max-md:break-words">
            {league.leagueName}
            {league.seasonLabel ? ` · ${league.seasonLabel}` : ''}
          </p>
        </div>
        {league.record ? (
          <div className="shrink-0 text-right">
            <p className="font-display text-xl font-bold tabular-nums leading-none text-foreground">
              {league.record.wins}–{league.record.losses}
              {league.record.draws > 0 ? `–${league.record.draws}` : ''}
            </p>
            <p className="mt-1 text-xs font-semibold text-muted-foreground">
              {ordinal(league.record.rank)} of {league.record.teams}
            </p>
          </div>
        ) : null}
      </header>

      {league.form.length > 0 ? (
        <div className="px-4 pb-3 sm:px-5">
          <FormGuide form={league.form} />
        </div>
      ) : null}

      {inSeason && league.matchup ? <Scorecard league={league} matchup={league.matchup} /> : null}
      {inSeason && !league.matchup ? (
        <p className="border-t border-border px-4 py-4 text-sm text-muted-foreground sm:px-5">
          {leagueStatusLabel(league.status, league.timeZone, now)}
        </p>
      ) : null}
      {!inSeason ? <DraftBody league={league} now={now} /> : null}

      <nav
        aria-label={`${league.teamName} shortcuts`}
        className="mt-auto grid auto-cols-fr grid-flow-col border-t border-border bg-muted max-md:grid-flow-row max-md:grid-cols-2"
      >
        {links.map((link) => (
          <Link
            key={link.label}
            href={link.href}
            className={`inline-flex min-h-11 items-center justify-center whitespace-nowrap px-1 text-xs font-semibold text-foreground hover:bg-accent hover:text-accent-foreground sm:px-2 sm:text-sm max-md:border-border max-md:text-sm max-md:odd:border-r max-md:nth-[n+3]:border-t ${focusRing}`}
          >
            {link.label}
            {link.label === 'Lineup' && league.lineup ? (
              <span className="ml-1.5 text-xs font-medium tabular-nums text-muted-foreground">
                {league.lineup.filled}/{league.lineup.required}
              </span>
            ) : null}
          </Link>
        ))}
      </nav>
    </article>
  );
}

export function RailSection({
  id,
  title,
  count,
  children,
}: {
  id: string;
  title: string;
  count?: number;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="overflow-hidden border border-border bg-card">
      <h2
        id={id}
        className="heading-card flex items-baseline justify-between border-b border-border px-4 py-3 text-foreground"
      >
        {title}
        {count ? (
          <span className="font-sans text-sm font-semibold tabular-nums text-muted-foreground">
            {count}
          </span>
        ) : null}
      </h2>
      {children}
    </section>
  );
}

export const RAIL_PREVIEW = 4;

export function NeedsYouRail({
  items,
  id = 'needs-you',
}: {
  items: NeedsYouItem[];
  /** Starts this list's element ids: a phone has a second copy above the league cards. */
  id?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? items : items.slice(0, RAIL_PREVIEW);
  const hidden = items.length - visible.length;

  return (
    <RailSection id={`${id}-heading`} title="Needs you now" count={items.length}>
      {items.length === 0 ? (
        <p className="px-4 py-4 text-sm text-muted-foreground">Nothing needs you right now.</p>
      ) : (
        <ul id={`${id}-list`} className="divide-y divide-border">
          {visible.map((item) => (
            <li key={item.key}>
              <Link
                href={item.href}
                className={`flex items-center gap-3 px-4 py-3 hover:bg-muted ${focusRing}`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-foreground">{item.title}</span>
                  <span className="block truncate text-xs text-muted-foreground max-md:whitespace-normal max-md:break-words">
                    {item.leagueLabel}
                  </span>
                  {item.detail ? (
                    <span className="block text-xs text-muted-foreground">{item.detail}</span>
                  ) : null}
                </span>
                <span className="inline-flex shrink-0 items-center text-sm font-semibold text-primary">
                  {item.action}
                  <ChevronRight className="size-4" aria-hidden="true" />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {items.length > RAIL_PREVIEW ? (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={`${id}-list`}
          onClick={() => setExpanded((value) => !value)}
          className={`flex min-h-11 w-full items-center justify-center gap-1.5 border-t border-border text-sm font-semibold text-foreground hover:bg-muted ${focusRing}`}
        >
          <DisclosureChevron open={expanded} />
          {expanded ? 'Show fewer tasks' : `Show ${hidden} more tasks`}
        </button>
      ) : null}
    </RailSection>
  );
}

export function SecondaryLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className={buttonStyles()}>
      {children}
    </Link>
  );
}
