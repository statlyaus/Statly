import { ArrowDown, ArrowUp } from 'lucide-react';

import { ResultChip } from '@/components/scores/MatchupScore';
import { badgeStyles } from '@/components/ui/controlStyles';

import { formatChance } from './raceFormat';
import { RESULT_TO_CHIP, type LadderSpot, type StandingsTeam } from './standingsFormat';

/** Pieces shared by the Standings ladder, the Overview ladder and the Race view. */

/** An empty logo square beside "Open spot", or the imported team that holds the place. */
export function OpenSpotName({ spot }: { spot: LadderSpot }): React.JSX.Element {
  return (
    <span className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground sm:gap-2.5">
      <span
        aria-hidden="true"
        className="size-7 shrink-0 rounded border border-dashed border-muted-foreground"
      />
      {spot.teamName ? (
        <span className="min-w-0">
          <span className="block break-words font-semibold leading-tight">{spot.teamName}</span>
          <span className="block text-xs">Not claimed yet</span>
        </span>
      ) : (
        'Open spot'
      )}
    </span>
  );
}

export function Movement({ value }: { value: number | null }): React.JSX.Element {
  if (value === null || value === 0) {
    return (
      <span className="w-7 text-xs text-muted-foreground">
        <span aria-hidden="true">–</span>
        <span className="sr-only">{value === 0 ? 'no change' : ''}</span>
      </span>
    );
  }
  const up = value > 0;
  return (
    <span className="inline-flex w-7 items-center text-xs font-semibold text-foreground">
      {up ? (
        <ArrowUp aria-hidden="true" className="size-3" />
      ) : (
        <ArrowDown aria-hidden="true" className="size-3" />
      )}
      {Math.abs(value)}
      <span className="sr-only">
        {up ? ' up' : ' down'} {Math.abs(value) === 1 ? 'place' : 'places'} since last round
      </span>
    </span>
  );
}

export function FormChips({ form }: { form: StandingsTeam['form'] }): React.JSX.Element {
  if (form.length === 0)
    return (
      <span className="text-muted-foreground">
        <span aria-hidden="true">–</span>
        <span className="sr-only">No results yet</span>
      </span>
    );
  return (
    <span className="flex gap-1" aria-label={`Last ${form.length}: ${form.join(' ')}`} role="img">
      {form.map((result, index) => (
        <ResultChip key={index} result={RESULT_TO_CHIP[result]} className="size-5" />
      ))}
    </span>
  );
}

/** Finals chance as a number over a cobalt bar; "In" or "Out" once it is certain. */
export function FinalsChance({ finals }: { finals: StandingsTeam['finals'] }): React.JSX.Element {
  if (!finals)
    return (
      <span className="block text-right text-muted-foreground">
        <span aria-hidden="true">–</span>
        <span className="sr-only">No finals chance yet</span>
      </span>
    );
  return (
    <span className="flex flex-col items-end gap-1">
      <span
        className={`font-sans text-base font-bold leading-none tabular-nums ${
          finals.status === 'CLINCHED'
            ? 'text-primary'
            : finals.status === 'OUT'
              ? 'text-muted-foreground'
              : 'text-foreground'
        }`}
      >
        {formatChance(finals)}
      </span>
      <span aria-hidden="true" className="h-1.5 w-full max-w-16 overflow-hidden bg-muted">
        <span
          className="block h-full bg-primary"
          style={{ width: `${Math.round(finals.chance * 100)}%` }}
        />
      </span>
    </span>
  );
}

/** The FINALS tape and cobalt rule that sits under the last finals place. */
export function FinalsDivider({ className = '' }: { className?: string }): React.JSX.Element {
  return (
    <div aria-hidden="true" className={`flex items-center gap-2 ${className}`}>
      <span className={badgeStyles({ tone: 'brand', size: 'md' })}>Finals</span>
      <span className="h-0.5 flex-1 bg-primary" />
    </div>
  );
}
