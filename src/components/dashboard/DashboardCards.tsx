'use client';

import type React from 'react';
import { useState } from 'react';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

import {
  CategoryBoxScore,
  MatchupScoreLine,
  resultStyle,
  TeamMark,
} from '@/components/scores/MatchupScore';
import { DisclosureChevron } from '@/components/ui/Disclosure';
import { buttonStyles, focusInset, focusOutline } from '@/components/ui/controlStyles';
import { formatLeagueTime } from '@/lib/leagueTime';
import type {
  CategoryResult,
  FormResult,
  ManagerHomeLeague,
  ManagerHomeMatchup,
} from '@/server/dashboard/managerHome';

import {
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
          />
        ) : (
          <p className="text-sm text-muted-foreground">Bye this round.</p>
        )}
      </div>

      <div className="mt-4">
        <CategoryBoxScore
          caption={`${matchup.roundLabel} category box score, ${league.teamName} against ${opponentName}`}
          categories={matchup.categories}
        />
      </div>
    </div>
  );
}

export function DraftBody({ league, now }: { league: ManagerHomeLeague; now: Date }) {
  const { status } = league;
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
  return (
    <div className="border-t border-border px-4 py-4 text-sm sm:px-5">
      <p className="font-semibold text-foreground">
        {leagueStatusLabel(status, league.timeZone, now)}
      </p>
      <p className="mt-0.5 text-muted-foreground">
        {plural(league.memberCount, 'team', 'teams')} of {league.maxTeams} joined
      </p>
    </div>
  );
}

export function TeamCard({ league, now }: { league: ManagerHomeLeague; now: Date }) {
  const base = `/leagues/${encodeURIComponent(league.leagueId)}`;
  const inSeason = !league.status.kind.startsWith('draft_');
  const links = inSeason
    ? [
        { label: 'Match centre', href: `${base}?tab=matchups` },
        { label: 'Lineup', href: `${base}?tab=lineup` },
        { label: 'Ladder', href: `${base}?tab=standings` },
        { label: 'Trades', href: `${base}?tab=trades` },
      ]
    : [
        { label: 'League', href: base },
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
          <h3
            id={`team-${league.leagueId}`}
            className="font-display text-xl font-bold leading-tight text-foreground"
          >
            {/* The link truncates, not the heading, so the heading cannot cut off its focus ring. */}
            <Link
              href={base}
              className={`inline-block max-w-full truncate align-top hover:underline ${focusOutline}`}
            >
              {league.teamName}
            </Link>
          </h3>
          <p className="truncate text-sm text-muted-foreground">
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
        className="mt-auto grid auto-cols-fr grid-flow-col border-t border-border bg-muted"
      >
        {links.map((link) => (
          <Link
            key={link.label}
            href={link.href}
            className={`inline-flex min-h-11 items-center justify-center whitespace-nowrap px-1 text-xs font-semibold text-foreground hover:bg-accent hover:text-accent-foreground sm:px-2 sm:text-sm ${focusRing}`}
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
        className="flex items-baseline justify-between border-b border-border px-4 py-3 font-display text-lg font-bold text-foreground"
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

export function NeedsYouRail({ items }: { items: NeedsYouItem[] }) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? items : items.slice(0, RAIL_PREVIEW);
  const hidden = items.length - visible.length;

  return (
    <RailSection id="needs-you-heading" title="Needs you now" count={items.length}>
      {items.length === 0 ? (
        <p className="px-4 py-4 text-sm text-muted-foreground">Nothing needs you right now.</p>
      ) : (
        <ul id="needs-you-list" className="divide-y divide-border">
          {visible.map((item) => (
            <li key={item.key}>
              <Link
                href={item.href}
                className={`flex items-center gap-3 px-4 py-3 hover:bg-muted ${focusRing}`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-foreground">{item.title}</span>
                  <span className="block truncate text-xs text-muted-foreground">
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
          aria-controls="needs-you-list"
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
