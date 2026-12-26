'use client';

import type { ReactElement } from 'react';

import { buttonStyles } from '@/components/ui/controlStyles';

import { chooseClub, useFixturePreferences } from './fixturePreferences';

/** Makes this the visitor's club, or stops it being so. */
export function YourClubButton({ club }: { readonly club: string }): ReactElement {
  const { club: yours } = useFixturePreferences();
  const chosen = yours === club;
  return (
    <button
      type="button"
      onClick={() => chooseClub(chosen ? '' : club)}
      className={buttonStyles({ variant: 'outline' })}
    >
      {chosen ? 'Stop following' : `Follow ${club}`}
    </button>
  );
}
