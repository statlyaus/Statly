'use client';

import { useEffect, useRef } from 'react';
import { fetchApi } from '@/lib/api';
import type { DraftParticipant } from '@/types/draft';
import { getPickOrder, normalizeCommandPick, normalizeSnapshot, toArray } from './draftNormalize';
import type { NormalizedDraftSnapshot } from './draftReducer';

const RESYNC_PICK_PAGE_SIZE = 200;
const RESYNC_MAX_PICK_PAGES = 50;
const RESYNC_FIRST_RETRY_MS = 1000;
const RESYNC_MAX_RETRY_MS = 15_000;

/** A conditional 304 would hand back a cached body with an old server time, so every read is fresh. */
export const NO_STORE_READ: RequestInit = {
  cache: 'no-store',
  headers: { 'Cache-Control': 'no-cache' },
};

/** 1 s, 2 s, 4 s and so on, capped at 15 s. */
export function getResyncRetryDelayMs(attempt: number): number {
  return Math.min(RESYNC_FIRST_RETRY_MS * 2 ** attempt, RESYNC_MAX_RETRY_MS);
}

/**
 * Reads the draft and every persisted pick into one baseline that carries the pick set, which is
 * what clears a pending resync. Picks are read first: a pick made between the two reads then shows
 * as a turn that moved on, which the persisted-pick hydration fills in, never as a pick on the
 * board while its maker still looks to be on the clock.
 */
export async function loadDraftResyncBaseline(
  draftId: string,
  knownParticipants: DraftParticipant[]
): Promise<NormalizedDraftSnapshot> {
  const rawPicks: unknown[] = [];
  for (let page = 1; page <= RESYNC_MAX_PICK_PAGES; page += 1) {
    const res = await fetchApi(
      `drafts/${draftId}/picks?page=${page}&pageSize=${RESYNC_PICK_PAGE_SIZE}`,
      NO_STORE_READ
    );
    const pagePicks = toArray<unknown>(res?.data?.picks ?? res?.picks);
    rawPicks.push(...pagePicks);
    if (!res?.data?.pagination?.hasMore || pagePicks.length === 0) break;
  }

  const res = await fetchApi(`drafts/${draftId}`, NO_STORE_READ);
  const snapshot = normalizeSnapshot(res?.data ?? res);
  const participants = snapshot.participants.length > 0 ? snapshot.participants : knownParticipants;
  const picks = rawPicks
    .flatMap((rawPick) => {
      const pick = normalizeCommandPick(rawPick, participants);
      return pick ? [pick] : [];
    })
    .sort((a, b) => getPickOrder(a) - getPickOrder(b));

  return { ...snapshot, picks, includesPicks: true };
}

/**
 * While a resync is pending, runs `resync` and then again on a capped backoff until the pending
 * flag clears or the room unmounts. It never reports an error: the room stays on screen with
 * picks paused, and the next attempt is the recovery.
 */
export function useDraftResync(needsResync: boolean, resync: () => Promise<void>): void {
  const resyncRef = useRef(resync);
  useEffect(() => {
    resyncRef.current = resync;
  }, [resync]);

  useEffect(() => {
    if (!needsResync) return;
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const attempt = async (attemptNumber: number) => {
      try {
        await resyncRef.current();
      } catch {
        // Retried below.
      }
      // A successful read clears the flag and this effect's cleanup cancels the retry. A read
      // that could not clear it (an older revision, or a socket that owns the room) tries again.
      if (cancelled) return;
      retryTimer = setTimeout(() => {
        retryTimer = null;
        void attempt(attemptNumber + 1);
      }, getResyncRetryDelayMs(attemptNumber));
    };

    void attempt(0);
    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [needsResync]);
}
