import { useEffect, useState } from 'react';

import type { MatchScore } from '@/lib/aflFixtureView';
import type { ScoreTimeline } from '@/lib/aflScoreTimeline';

const keyOf = (score: MatchScore | null) =>
  score && [score.state, score.homePoints, score.awayPoints, score.clock].join(' ');

/**
 * How the score has moved, asked for again whenever the score on the page (`useLiveScores`) moves on
 * from the one the page came with. If it cannot be had, the graph stays as it was.
 */
export function useScoreTimeline(
  slug: string,
  loaded: ScoreTimeline,
  loadedScore: MatchScore | null,
  score: MatchScore | null
): ScoreTimeline {
  const [latest, setLatest] = useState(loaded);
  const key = keyOf(score);
  const stale = key !== null && key !== keyOf(loadedScore);
  useEffect(() => {
    if (!stale) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch(`/api/afl-scores/${slug}`, { signal: controller.signal });
        if (response.ok) setLatest((await response.json()) as ScoreTimeline);
      } catch {
        // The next change of score asks again.
      }
    })();
    return () => controller.abort();
  }, [slug, key, stale]);
  return latest;
}
