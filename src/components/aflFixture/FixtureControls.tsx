'use client';

import type { ReactElement } from 'react';

import { buttonStyles, fieldStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { chooseClub, chooseHideScores, useFixturePreferences } from './fixturePreferences';

/** The visitor's club and whether scores show. Both are kept in this browser. */
export function FixtureControls({ clubs }: { readonly clubs: readonly string[] }): ReactElement {
  const { club, hideScores } = useFixturePreferences();
  return (
    <div className="flex flex-wrap items-center gap-3 sm:gap-x-6">
      <label className="flex items-center gap-2 font-display text-sm font-semibold text-foreground">
        Your club
        <select
          value={clubs.includes(club) ? club : ''}
          onChange={(event) => chooseClub(event.target.value)}
          className={cn(fieldStyles(), 'w-34 sm:w-48')}
        >
          <option value="">None chosen</option>
          {clubs.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </label>
      <button
        type="button"
        onClick={() => chooseHideScores(!hideScores)}
        className={buttonStyles({ variant: 'outline' })}
      >
        {hideScores ? 'Show scores' : 'Hide scores'}
      </button>
    </div>
  );
}
