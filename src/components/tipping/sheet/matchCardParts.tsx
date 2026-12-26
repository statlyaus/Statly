import type { ReactElement } from 'react';
import { Check } from 'lucide-react';

import { ClubSquare } from '@/components/ui/ClubSquare';
import { chipStyles, noTilt } from '@/components/ui/controlStyles';
import { getTeamAbbreviation } from '@/lib/teamLogos';
import { cn } from '@/lib/utils';
import type { MatchIntel, TeamFormPip, TeamLadderStanding } from '@/server/tipping/matchIntel';

import {
  formatCountdown,
  formatLadderRecord,
  formatMatchDayHeading,
  formatMatchTime,
  isLockImminent,
} from '../tippingFormat';
import { TeamFormPips } from './TeamFormPips';

/** The parts of a match you pick from, shared by the tip sheet and the Gauntlet. */

export const matchCardStyles = 'ground-white border border-border bg-card';

export function MatchDayHeading({
  id,
  level: Heading,
  startTimeUtc,
  matches,
}: {
  readonly id: string;
  readonly level: 'h2' | 'h3';
  readonly startTimeUtc: string;
  readonly matches: number;
}): ReactElement {
  return (
    <div className="flex items-center justify-between gap-2 border-b border-border pb-1.5">
      <Heading
        id={id}
        className="font-display text-xs font-extrabold uppercase tracking-[0.08em] text-muted-foreground"
      >
        {formatMatchDayHeading(startTimeUtc)}
      </Heading>
      <span className="font-sans text-xs tabular-nums text-muted-foreground">
        {matches} {matches === 1 ? 'match' : 'matches'}
      </span>
    </div>
  );
}

export function MatchTimeAndVenue({
  startTimeUtc,
  venue,
}: {
  readonly startTimeUtc: string;
  readonly venue: string;
}): ReactElement {
  return (
    <>
      <span className="font-display text-xs font-extrabold text-foreground">
        {formatMatchTime(startTimeUtc)}
      </span>
      {venue ? (
        <>
          <span aria-hidden="true" className="text-muted-foreground">
            ·
          </span>
          <span className="font-sans text-xs text-muted-foreground">{venue}</span>
        </>
      ) : null}
    </>
  );
}

export function LockCountdown({
  startTimeUtc,
  nowMs,
}: {
  readonly startTimeUtc: string;
  /** Null until the browser's clock is read, so the server never renders a time. */
  readonly nowMs: number | null;
}): ReactElement | null {
  if (nowMs === null) return null;
  return (
    <span
      className={cn(
        'font-sans text-xs tabular-nums',
        isLockImminent(startTimeUtc, nowMs)
          ? 'font-semibold text-warning-text'
          : 'text-muted-foreground'
      )}
    >
      {formatCountdown(startTimeUtc, nowMs)}
    </span>
  );
}

function LadderMeta({
  standing,
  season,
}: {
  readonly standing: TeamLadderStanding | null;
  readonly season: number;
}): ReactElement | null {
  if (!standing) return null;
  const prefix = standing.ladderSeason < season ? `${standing.ladderSeason} ` : '';
  return (
    <span className="font-sans text-xs tabular-nums text-muted-foreground">
      {prefix}#{standing.rank} · {formatLadderRecord(standing)}
    </span>
  );
}

export interface TeamTile {
  readonly club: string;
  readonly picked: boolean;
  readonly onSelect: () => void;
  /** Replaces Home or Away, such as "Used R5" or "Saving". */
  readonly status?: string;
  readonly disabled?: boolean;
  /** Presses are ignored but the tile keeps keyboard focus, which `disabled` would drop. */
  readonly busy?: boolean;
}

function TeamPickerTile({
  club,
  side,
  picked,
  onSelect,
  status,
  disabled = false,
  busy = false,
  otherPicked,
  standing,
  form,
  season,
}: TeamTile & {
  readonly side: 'Home' | 'Away';
  readonly otherPicked: boolean;
  readonly standing: TeamLadderStanding | null;
  readonly form: readonly TeamFormPip[];
  readonly season: number;
}): ReactElement {
  return (
    <button
      type="button"
      aria-pressed={picked}
      disabled={disabled}
      aria-disabled={busy || undefined}
      onClick={() => {
        if (!busy) onSelect();
      }}
      className={cn(
        chipStyles({ picked }),
        noTilt,
        'flex h-auto min-h-[4.75rem] w-full flex-col items-stretch justify-between gap-2 px-4 py-3 text-left',
        picked && 'shadow-hard',
        !picked && otherPicked && 'border-border bg-muted text-foreground hover:border-foreground',
        busy && 'cursor-progress',
        disabled &&
          'cursor-not-allowed border-dashed border-border bg-muted text-muted-foreground hover:border-border hover:bg-muted'
      )}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2.5">
          <ClubSquare club={club} />
          <span className="truncate font-display text-base font-extrabold">{club}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          <span
            className={cn(
              'font-display text-[0.6875rem] font-bold uppercase tracking-[0.08em]',
              picked ? 'text-warning-foreground' : 'text-muted-foreground'
            )}
          >
            {status ?? side}
          </span>
          {picked ? (
            <span
              aria-hidden="true"
              className="inline-flex size-5 items-center justify-center bg-foreground text-background"
            >
              <Check className="size-3.5" strokeWidth={3} />
            </span>
          ) : null}
        </span>
      </span>

      {standing || form.length > 0 ? (
        <span className="flex flex-wrap items-center justify-between gap-2">
          <LadderMeta standing={standing} season={season} />
          <TeamFormPips form={form} club={club} />
        </span>
      ) : null}
    </button>
  );
}

/** The two clubs side by side, or stacked on phones. */
export function TeamPicker({
  season,
  intel,
  home,
  away,
}: {
  readonly season: number;
  readonly intel: MatchIntel | null;
  readonly home: TeamTile;
  readonly away: TeamTile;
}): ReactElement {
  return (
    <div className="grid grid-cols-1 items-stretch gap-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
      <TeamPickerTile
        {...home}
        side="Home"
        otherPicked={away.picked}
        standing={intel?.homeLadder ?? null}
        form={intel?.homeForm ?? []}
        season={season}
      />
      <div className="hidden items-center justify-center sm:flex" aria-hidden="true">
        <span className="inline-flex size-7 items-center justify-center border border-border bg-muted font-display text-xs font-extrabold text-muted-foreground">
          v
        </span>
      </div>
      <TeamPickerTile
        {...away}
        side="Away"
        otherPicked={home.picked}
        standing={intel?.awayLadder ?? null}
        form={intel?.awayForm ?? []}
        season={season}
      />
    </div>
  );
}

/** Head to head, and the home club's record at the ground. */
export function MatchIntelFooter({
  homeTeam,
  awayTeam,
  intel,
}: {
  readonly homeTeam: string;
  readonly awayTeam: string;
  readonly intel: MatchIntel | null;
}): ReactElement | null {
  if (!intel || (!intel.h2h && !intel.homeVenueRecord)) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border pt-2.5 font-sans text-xs text-muted-foreground">
      {intel.h2h ? (
        <span>
          <strong className="font-semibold text-foreground">Last {intel.h2h.total} H2H:</strong>{' '}
          {getTeamAbbreviation(homeTeam)} {intel.h2h.homeWins}–{intel.h2h.awayWins}
          {intel.h2h.draws > 0 ? `–${intel.h2h.draws}` : ''} {getTeamAbbreviation(awayTeam)}
          {intel.h2h.lastMeeting
            ? ` · Last: ${
                intel.h2h.lastMeeting.winner
                  ? `${getTeamAbbreviation(intel.h2h.lastMeeting.winner)} by ${intel.h2h.lastMeeting.margin}`
                  : 'Draw'
              }`
            : ''}
        </span>
      ) : null}
      {intel.homeVenueRecord ? (
        <span>
          <strong className="font-semibold text-foreground">
            At {intel.homeVenueRecord.venue}:
          </strong>{' '}
          {getTeamAbbreviation(homeTeam)} {intel.homeVenueRecord.wins}–
          {intel.homeVenueRecord.losses}
          {intel.homeVenueRecord.draws > 0 ? `–${intel.homeVenueRecord.draws}` : ''}
        </span>
      ) : null}
    </div>
  );
}
