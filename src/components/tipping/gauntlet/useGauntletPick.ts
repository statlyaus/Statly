'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';

import { saveAccountName, saveGauntletPick } from '@/lib/tippingClient';
import type { GauntletMatchOption } from '@/server/tipping/gauntletView';

import type { PlayableGauntlet } from './gauntletCopy';

/** The account's own limits (src/app/api/account/route.ts). */
export const NAME_MIN = 2;
export const NAME_MAX = 60;

export interface PickedClub {
  readonly club: string;
  readonly startTimeUtc: string | null;
}

/** Saves a pick, asking for a name first when the account has none, then reloads the page's data. */
export function useGauntletPick(view: PlayableGauntlet, round: number) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [saving, setSaving] = useState<string | null>(null);
  const inFlight = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [nameRefused, setNameRefused] = useState(false);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  // Holds only until the reloaded view arrives, which then says what is picked.
  const [saved, setSaved] = useState<(PickedClub & { basis: PlayableGauntlet }) | null>(null);

  const askName = view.needsName || nameRefused;

  /** Resolves false when the name has to be fixed first. */
  async function pickClub(match: GauntletMatchOption, club: string): Promise<boolean> {
    if (inFlight.current || refreshing) return true;
    const trimmed = name.trim();
    if (askName && (trimmed.length < NAME_MIN || trimmed.length > NAME_MAX)) {
      setNameError(`Enter a name of ${NAME_MIN} to ${NAME_MAX} characters, then pick your club.`);
      return false;
    }
    inFlight.current = true;
    setSaving(club);
    setError(null);
    setNameError(null);
    try {
      if (askName) {
        const named = await saveAccountName(trimmed);
        if (!named.ok) {
          setNameError(`Name and pick not saved. ${named.error}`);
          return false;
        }
        setNameRefused(false);
      }
      const result = await saveGauntletPick({
        season: view.season,
        round,
        matchUid: match.matchUid,
        pickedClub: club,
      });
      if (result.ok) {
        setSaved({ club, startTimeUtc: match.startTimeUtc, basis: view });
      } else if (result.code === 'name-required') {
        setNameRefused(true);
        setNameError('Pick not saved. Enter the name other players will see, then pick your club.');
      } else {
        setError(`Pick not saved. ${result.error}`);
      }
      startRefresh(() => router.refresh());
      return result.ok || result.code !== 'name-required';
    } finally {
      inFlight.current = false;
      setSaving(null);
    }
  }

  return {
    pickClub,
    busy: saving !== null || refreshing,
    saving,
    error,
    saved: saved?.basis === view ? saved : null,
    askName,
    name,
    setName,
    nameError,
  };
}
