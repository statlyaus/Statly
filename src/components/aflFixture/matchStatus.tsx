import type { ReactElement } from 'react';

import { badgeStyles } from '@/components/ui/controlStyles';
import { MATCH_OVER_AFTER_MS, type MatchScore } from '@/lib/aflFixtureView';

/** Where a started match is up to. Null before the bounce, when the start time says it all. */
export function MatchStatus({
  startTimeUtc,
  score,
  nowMs,
  brief = false,
}: {
  readonly startTimeUtc: string;
  readonly score: MatchScore | null;
  readonly nowMs: number | null;
  /** Leaves out when a delayed score was last right, where the row has no space for it. */
  readonly brief?: boolean;
}): ReactElement | null {
  if (!score) {
    const start = Date.parse(startTimeUtc);
    if (nowMs === null || nowMs < start) return null;
    return <span>{nowMs < start + MATCH_OVER_AFTER_MS ? 'Started' : 'Result to come'}</span>;
  }
  switch (score.state) {
    case 'live':
      return (
        <span data-status="live" className="inline-flex items-center gap-2">
          <span className={badgeStyles({ tone: 'live', size: 'sm', caps: false })}>Live</span>
          {score.clock ? <span className="tabular-nums">{score.clock}</span> : null}
        </span>
      );
    case 'delayed':
      return <span>Score delayed{score.clock && !brief ? `, last at ${score.clock}` : ''}</span>;
    case 'abandoned':
      return <span>Abandoned</span>;
    default:
      return <span>Full time</span>;
  }
}

/** Whether to draw a club's score heavier: it is ahead, or level. */
export function isAhead(own: number | null, other: number | null): boolean {
  return own !== null && other !== null && own >= other;
}
