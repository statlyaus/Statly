import type { ReactElement } from 'react';

import { SketchJumper } from '@/components/fantasyHome/SketchJumper';
import { badgeStyles } from '@/components/ui/controlStyles';
import type {
  PracticeDraftPick,
  PracticeDraftState,
  PracticeDraftTeam,
} from '@/lib/draft/practiceDraftEngine';
import { getTeamAbbreviation } from '@/lib/teamLogos';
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
        'grid grid-cols-[2rem_auto_minmax(0,1fr)_auto] items-center gap-x-2.5 border-b border-border px-3.5 py-2.5',
        team?.isUser && 'ground-sun'
      )}
    >
      <span className="text-lg font-black leading-none tabular-nums">
        <span className="sr-only">Pick </span>
        {pick.pickNumber}
      </span>
      <SketchJumper club={pick.player.club} className="w-8" />
      <span className="min-w-0">
        <span className="block break-words text-sm font-bold leading-5">{pick.player.name}</span>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs leading-5 text-muted-foreground">
          {team?.name}
          <ValueBadge pick={pick} />
        </span>
      </span>
      <span className="w-14 text-xs leading-5">
        <span className="block font-bold">{pick.player.position}</span>
        <abbr title={pick.player.club} className="block text-muted-foreground no-underline">
          {getTeamAbbreviation(pick.player.club)}
        </abbr>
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
