import { useEffect, useState } from 'react';

import {
  LIVE_SCORE_STALE_MS,
  MATCH_OVER_AFTER_MS,
  RECENT_SCORES_MS,
  type MatchScore,
} from '@/lib/aflFixtureView';

const POLL_MS = 30_000;

export interface ScoredMatch {
  readonly matchUid: string;
  readonly startTimeUtc: string;
  readonly score: MatchScore | null;
}

/** Whether the match started within `withinMs` and has no official result yet. */
function isUnsettled(match: ScoredMatch, nowMs: number, withinMs: number): boolean {
  const start = Date.parse(match.startTimeUtc);
  const settled = match.score?.state === 'final' || match.score?.state === 'abandoned';
  return !settled && start <= nowMs && nowMs < start + withinMs;
}

export interface LiveScores {
  /** The browser's clock; null until the page has loaded, so the server never renders a time. */
  readonly nowMs: number | null;
  readonly scoreOf: (match: ScoredMatch) => MatchScore | null;
}

/**
 * The scores to show beside these matches. Asks for new ones every 30 seconds while one of them may
 * be in play and the page is on screen, and once on opening or coming back to a page whose matches
 * have since finished.
 */
export function useLiveScores(matches: readonly ScoredMatch[]): LiveScores {
  const [nowMs, setNowMs] = useState<number | null>(null);
  const [openedMs, setOpenedMs] = useState<number | null>(null);
  // Each score with the time it was last received. An answer that leaves a match out does not vouch
  // for the score already on screen.
  const [received, setReceived] = useState<Record<string, { score: MatchScore; atMs: number }>>({});

  useEffect(() => {
    const controller = new AbortController();
    const refresh = async (withinMs: number) => {
      const now = Date.now();
      setNowMs(now);
      setOpenedMs((opened) => opened ?? now);
      if (document.visibilityState !== 'visible') return;
      if (!matches.some((match) => isUnsettled(match, now, withinMs))) return;
      try {
        const response = await fetch('/api/afl-scores', { signal: controller.signal });
        if (!response.ok) return;
        const body = (await response.json()) as { scores: Record<string, MatchScore> };
        const atMs = Date.now();
        const answer = Object.entries(body.scores).map(([uid, score]) => [uid, { score, atMs }]);
        setReceived((before) => ({ ...before, ...Object.fromEntries(answer) }));
      } catch {
        // The last score stays up and turns to "delayed" once it is too old (scoreOf).
      }
    };
    const onVisible = () => void refresh(RECENT_SCORES_MS);
    onVisible();
    const timer = window.setInterval(() => void refresh(MATCH_OVER_AFTER_MS), POLL_MS);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [matches]);

  return {
    nowMs,
    scoreOf: (match) => {
      // An official result always stands, whatever this browser last heard.
      if (match.score?.state === 'final' || match.score?.state === 'abandoned') return match.score;
      const latest = received[match.matchUid];
      const score = latest?.score ?? match.score;
      if (score?.state !== 'live' || nowMs === null) return score;
      // With no answer from the server for a while, the score on screen is no longer live.
      const heardMs = latest?.atMs ?? openedMs ?? nowMs;
      return nowMs - heardMs <= LIVE_SCORE_STALE_MS ? score : { ...score, state: 'delayed' };
    },
  };
}
