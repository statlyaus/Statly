import type { ReactElement } from 'react';

import { ordinal } from '@/components/league/standings/raceFormat';
import { ClubSquare } from '@/components/ui/ClubSquare';
import { chipStyles, noTilt } from '@/components/ui/controlStyles';
import { getTeamAbbreviation, getTeamName } from '@/lib/teamLogos';
import { cn } from '@/lib/utils';
import type { GauntletLadderSpot } from '@/server/tipping/gauntletView';

import { formatLadderRecord, shortRoundLabel } from '../tippingFormat';

export function ClubChip({
  club,
  round,
  usedInRound,
  ladder,
  picked,
  saving,
  busy,
  viewOnly,
  onPick,
}: {
  readonly club: string;
  readonly round: number;
  /** Another round that uses this club: an earlier one, or a later one picked ahead. */
  readonly usedInRound: number | null;
  readonly ladder: GauntletLadderSpot | null;
  readonly picked: boolean;
  /** This club's pick is being saved. */
  readonly saving: boolean;
  /** Some pick is being saved, so none can start. */
  readonly busy: boolean;
  readonly viewOnly: boolean;
  readonly onPick: () => void;
}): ReactElement {
  const used = usedInRound !== null && !picked;
  const name = getTeamName(club);
  return (
    <button
      type="button"
      aria-pressed={picked}
      disabled={used || viewOnly}
      // Not `disabled` while saving: that would drop keyboard focus from the club just pressed.
      aria-disabled={busy || undefined}
      onClick={() => {
        if (!busy && !picked) onPick();
      }}
      className={cn(
        chipStyles({ picked }),
        noTilt,
        'min-h-12 w-full min-w-0 flex-wrap justify-between gap-x-2 gap-y-0 px-3 py-1.5 text-left',
        busy && 'cursor-progress',
        (used || viewOnly) &&
          'cursor-not-allowed border-dashed border-border bg-muted text-muted-foreground hover:bg-muted'
      )}
    >
      <span className="flex min-w-0 items-center gap-2 font-extrabold">
        <ClubSquare club={club} />
        {name === getTeamAbbreviation(club) ? null : (
          <span className={cn('max-md:sr-only', used && 'line-through')}>{name}</span>
        )}
      </span>
      <span
        className={cn(
          'font-sans text-xs font-normal tabular-nums',
          picked ? 'text-warning-foreground' : 'text-muted-foreground'
        )}
      >
        {saving ? (
          'Saving'
        ) : used ? (
          `${usedInRound > round ? 'Picked' : 'Used'} ${shortRoundLabel(usedInRound)}`
        ) : picked ? (
          <b className="font-display font-extrabold">
            <span aria-hidden="true">✓ </span>Picked
          </b>
        ) : ladder ? (
          `${ordinal(ladder.rank)} · ${formatLadderRecord(ladder)}`
        ) : null}
      </span>
    </button>
  );
}
