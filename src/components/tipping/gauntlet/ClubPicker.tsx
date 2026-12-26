'use client';

import Link from 'next/link';
import { useRef, type ReactElement } from 'react';

import { ClubSquare } from '@/components/ui/ClubSquare';
import {
  alertStyles,
  fieldLabelStyles,
  fieldStyles,
  textLinkStyles,
} from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import type { GauntletMatchOption } from '@/server/tipping/gauntletView';

import { formatMatchDayKey, roundLabel, shortRoundLabel } from '../tippingFormat';
import {
  LockCountdown,
  MatchDayHeading,
  MatchIntelFooter,
  matchCardStyles,
  MatchTimeAndVenue,
  TeamPicker,
  type TeamTile,
} from '../sheet/matchCardParts';
import { useNowMs } from '../sheet/useNowMs';
import { aheadRound, gauntletHref, type PlayableGauntlet } from './gauntletCopy';
import { card, heading, listHeading, smallText } from './gauntletStyles';
import { pickNotice } from './pickNotice';
import { NAME_MAX, NAME_MIN, useGauntletPick } from './useGauntletPick';

const roundLink = cn(
  textLinkStyles,
  'inline-flex min-h-11 items-center text-sm underline decoration-current'
);

function byDay(matches: readonly GauntletMatchOption[]): [string, GauntletMatchOption[]][] {
  const days = new Map<string, GauntletMatchOption[]>();
  for (const match of matches) {
    const key = formatMatchDayKey(match.startTimeUtc);
    days.set(key, [...(days.get(key) ?? []), match]);
  }
  return [...days];
}

function StartedMatches({
  matches,
}: {
  readonly matches: readonly GauntletMatchOption[];
}): ReactElement | null {
  if (matches.length === 0) return null;
  return (
    <div className={card}>
      <h3 className={listHeading}>Started, too late to pick</h3>
      <ul className="divide-y divide-border">
        {matches.map((match) => (
          <li key={match.matchUid} className="flex items-center justify-between gap-4 py-2 text-sm">
            <span className="flex items-center gap-2 font-display font-bold">
              <ClubSquare club={match.homeTeam} />
              <span className="font-sans font-normal text-muted-foreground">v</span>
              <ClubSquare club={match.awayTeam} />
            </span>
            <span className="font-sans tabular-nums text-muted-foreground">
              {match.abandoned
                ? 'Abandoned'
                : match.score
                  ? `${match.score.home}–${match.score.away}`
                  : 'In play'}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ClubPicker({ view }: { readonly view: PlayableGauntlet }): ReactElement {
  const ahead = aheadRound(view);
  const round = ahead ?? view.round;
  const nameField = useRef<HTMLInputElement>(null);
  const pick = useGauntletPick(view, round);
  const nowMs = useNowMs();

  const stored = ahead === null ? view.pick : view.aheadPick;
  const picked = pick.saved ?? (stored?.startTimeUtc ? stored : null);
  // A later round opens once the first pick has entered the viewer.
  const viewOnly = view.phase === 'entry' && ahead !== null;
  const notice = pickNotice(view, round, picked);
  const open = view.matches.filter((match) => !match.started && !match.abandoned);
  const closed = view.matches.filter((match) => match.started || match.abandoned);

  async function choose(match: GauntletMatchOption, club: string) {
    if (!(await pick.pickClub(match, club))) nameField.current?.focus();
  }

  function tile(match: GauntletMatchOption, club: string, usedInRound: number | null): TeamTile {
    // By start too: a postponed match can give a club two in one round.
    const isPicked = picked?.club === club && picked.startTimeUtc === match.startTimeUtc;
    const used = usedInRound !== null && !isPicked;
    return {
      club,
      picked: isPicked,
      status:
        pick.saving === club
          ? 'Saving'
          : used
            ? `${usedInRound > round ? 'Picked' : 'Used'} ${shortRoundLabel(usedInRound)}`
            : undefined,
      disabled: used || viewOnly,
      busy: pick.busy,
      onSelect: () => {
        if (!isPicked) void choose(match, club);
      },
    };
  }

  return (
    <section aria-labelledby="pick-heading" className="space-y-4">
      <p role="status" className={cn(alertStyles({ tone: notice.tone }), 'p-4 font-sans text-sm')}>
        {notice.text}
      </p>
      {pick.error ? (
        <p role="alert" className={cn(alertStyles({ tone: 'error' }), 'p-4 font-sans text-sm')}>
          {pick.error}
        </p>
      ) : null}

      {pick.askName && !viewOnly ? (
        <div className={card}>
          <label className={fieldLabelStyles}>
            Name other players will see
            <input
              ref={nameField}
              type="text"
              value={pick.name}
              onChange={(event) => pick.setName(event.target.value)}
              maxLength={NAME_MAX}
              autoComplete="nickname"
              aria-invalid={pick.nameError ? true : undefined}
              aria-describedby="gauntlet-name-hint"
              className={cn(fieldStyles(), 'max-w-sm')}
            />
          </label>
          <p id="gauntlet-name-hint" className={cn(smallText, 'mt-1')}>
            {pick.nameError ? (
              <span role="alert" className="text-destructive-text">
                {pick.nameError}
              </span>
            ) : (
              `Use ${NAME_MIN} to ${NAME_MAX} characters. It saves with your pick.`
            )}
          </p>
        </div>
      ) : null}

      <div className="space-y-6" aria-busy={pick.busy}>
        <div className="flex flex-wrap items-center justify-between gap-x-4">
          <h2 id="pick-heading" className={heading}>
            {roundLabel(round)} pick
          </h2>
          <div className="flex flex-wrap gap-x-4">
            {ahead !== null ? (
              <Link href={gauntletHref(view.season)} className={roundLink}>
                Back to {roundLabel(view.round)}
              </Link>
            ) : null}
            {view.pickerNextRound !== null ? (
              <Link href={gauntletHref(view.season, view.pickerNextRound)} className={roundLink}>
                See {roundLabel(view.pickerNextRound)} matches
              </Link>
            ) : null}
          </div>
        </div>
        {byDay(open).map(([day, matches]) => (
          <section key={day} aria-labelledby={`pick-day-${day}`} className="space-y-3">
            <MatchDayHeading
              id={`pick-day-${day}`}
              level="h3"
              startTimeUtc={matches[0].startTimeUtc}
              matches={matches.length}
            />
            <ol className="space-y-3">
              {matches.map((match) => (
                <li key={match.matchUid} className={cn(matchCardStyles, 'space-y-4 p-4 sm:p-5')}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <MatchTimeAndVenue startTimeUtc={match.startTimeUtc} venue={match.venue} />
                    </div>
                    <LockCountdown startTimeUtc={match.startTimeUtc} nowMs={nowMs} />
                  </div>
                  <fieldset>
                    <legend className="sr-only">
                      Pick a club from {match.homeTeam} v {match.awayTeam}
                    </legend>
                    <TeamPicker
                      season={view.season}
                      intel={match.intel}
                      home={tile(match, match.homeTeam, match.homeUsedInRound)}
                      away={tile(match, match.awayTeam, match.awayUsedInRound)}
                    />
                  </fieldset>
                  <MatchIntelFooter
                    homeTeam={match.homeTeam}
                    awayTeam={match.awayTeam}
                    intel={match.intel}
                  />
                </li>
              ))}
            </ol>
          </section>
        ))}
        <StartedMatches matches={closed} />
      </div>
    </section>
  );
}
