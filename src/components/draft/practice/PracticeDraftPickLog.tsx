import type { ReactElement } from 'react';

import { ClubSquare } from '@/components/ui/ClubSquare';
import { badgeStyles } from '@/components/ui/controlStyles';
import type {
  PracticeDraftPick,
  PracticeDraftState,
  PracticeDraftTeam,
} from '@/lib/draft/practiceDraftEngine';
import { cn } from '@/lib/utils';

/** A player who went well after his rank, or well before it. */
function ValueBadge({ pick }: { pick: PracticeDraftPick }): ReactElement | null {
  const places = pick.pickNumber - pick.player.rank;
  if (places >= 5) {
    return (
      <span
        className={cn(badgeStyles({ caps: false }), 'bg-success-soft text-success')}
        title={`Picked ${places} places after his rank`}
      >
        Steal +{places}
      </span>
    );
  }
  if (places <= -8) {
    return (
      <span
        className={cn(badgeStyles({ caps: false }), 'bg-warning-soft text-warning-text')}
        title={`Picked ${-places} places before his rank`}
      >
        Reach
      </span>
    );
  }
  return null;
}

function PickRow({
  pick,
  team,
}: {
  pick: PracticeDraftPick;
  team: PracticeDraftTeam | undefined;
}): ReactElement {
  return (
    <li
      className={cn(
        'grid grid-cols-[2rem_minmax(0,1fr)_auto_4rem] items-center gap-x-2 border-b border-border px-3.5 py-2.5',
        team?.isUser && 'ground-sun'
      )}
    >
      <span className="text-lg font-black leading-none tabular-nums">
        <span className="sr-only">Pick </span>
        {pick.pickNumber}
      </span>
      <span className="min-w-0">
        <span className="block break-words text-sm font-bold leading-5">{pick.player.name}</span>
        <span className="block break-words text-xs leading-4 text-muted-foreground">
          {team?.name}
        </span>
      </span>
      <ValueBadge pick={pick} />
      <span className="col-start-4 text-xs">
        <span className="block font-bold leading-5">{pick.player.position}</span>
        <span className="block leading-4 text-muted-foreground">
          <ClubSquare club={pick.player.club} />
        </span>
      </span>
    </li>
  );
}

/** Every pick so far, newest first, under its round. */
export function PracticeDraftPickLog({
  draftState,
}: {
  draftState: PracticeDraftState;
}): ReactElement {
  if (draftState.picks.length === 0) {
    return (
      <p className="px-3.5 py-6 text-center text-sm text-muted-foreground">No picks made yet.</p>
    );
  }

  const teams = new Map(draftState.teams.map((team) => [team.id, team]));
  const rounds = new Map<number, PracticeDraftPick[]>();
  for (const pick of [...draftState.picks].reverse()) {
    rounds.set(pick.round, [...(rounds.get(pick.round) ?? []), pick]);
  }

  return (
    <>
      {[...rounds].map(([round, picks]) => (
        <section key={round} aria-label={`Round ${round}`}>
          <h3 className="sticky top-0 z-10 bg-muted px-3.5 py-1.5 text-xs font-bold">
            Round {round}
          </h3>
          <ol>
            {picks.map((pick) => (
              <PickRow key={pick.pickNumber} pick={pick} team={teams.get(pick.teamId)} />
            ))}
          </ol>
        </section>
      ))}
    </>
  );
}
