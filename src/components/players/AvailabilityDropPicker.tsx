'use client';

import Link from 'next/link';

import { buttonStyles } from '@/components/ui/controlStyles';

import type {
  DropCandidate,
  DropChoice,
  PlayerLeagueAvailability,
} from './usePlayerLeagueAvailability';

function myTeamHref(leagueId: string): string {
  return `/leagues/${encodeURIComponent(leagueId)}?tab=lineup`;
}

export function AvailabilityDropPicker({
  row,
  choice,
  onChoiceChange,
  pendingLeagueId,
  onConfirm,
}: {
  row: PlayerLeagueAvailability;
  choice: DropChoice;
  onChoiceChange: (choice: DropChoice | null) => void;
  pendingLeagueId: string | null;
  onConfirm: (drop: DropCandidate) => void;
}): React.JSX.Element {
  const selected = choice.candidates.find(
    (candidate) => candidate.playerId === choice.selectedPlayerId
  );
  const pending = pendingLeagueId === row.leagueId;
  const myTeamLink = (
    <Link href={myTeamHref(row.leagueId)} className="font-semibold text-primary underline">
      My Team
    </Link>
  );

  if (choice.candidates.length === 0) {
    return (
      <p className="mt-3 text-xs leading-5 text-muted-foreground">
        No player on your roster can be dropped right now. Manage your roster in {myTeamLink}.
      </p>
    );
  }

  return (
    <fieldset className="mt-3 border border-border p-3">
      <legend className="px-1 text-xs font-semibold text-foreground">
        Choose a player to drop
      </legend>
      <div className="space-y-1">
        {choice.candidates.map((candidate) => (
          <label
            key={candidate.playerId}
            className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-foreground"
          >
            <input
              type="radio"
              name={`drop-${row.leagueId}`}
              value={candidate.playerId}
              checked={choice.selectedPlayerId === candidate.playerId}
              onChange={() => onChoiceChange({ ...choice, selectedPlayerId: candidate.playerId })}
            />
            <span className="min-w-0 break-words">{candidate.name}</span>
            {(candidate.position || candidate.club) && (
              <span className="min-w-0 truncate text-xs text-muted-foreground">
                {[candidate.position, candidate.club].filter(Boolean).join(', ')}
              </span>
            )}
          </label>
        ))}
      </div>
      <p className="mt-2 text-xs leading-5 text-muted-foreground">
        The dropped player goes on waivers. You can also drop from {myTeamLink}.
      </p>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          disabled={!selected || pending}
          onClick={() => selected && onConfirm(selected)}
          className={buttonStyles({ variant: 'primary', size: 'sm' })}
        >
          {pending ? 'Adding' : selected ? `Add and drop ${selected.name}` : 'Add and drop'}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => onChoiceChange(null)}
          className={buttonStyles({ size: 'sm' })}
        >
          Cancel
        </button>
      </div>
    </fieldset>
  );
}
