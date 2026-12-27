import type { DawsonSeason, Pool } from './dawsonExample';

export type ScoreRow = { stat: string; count: number; weight: number; label: string };

/** The stats each part counts and what each is worth (`hpnPavCore.ts`), with his season's counts. */
export function scoreSheet(k: Pool, d: DawsonSeason): ScoreRow[] {
  const s = d.dawson.stats;
  const frees = s.freeKicksFor - s.freeKicksAgainst;
  if (k === 'off')
    return [
      { stat: 'Inside 50s', count: s.inside50s, weight: 1, label: '1' },
      { stat: 'Points scored', count: s.totalPoints, weight: 1, label: '1' },
      { stat: 'Goal assists', count: s.goalAssists, weight: 3, label: '3' },
      { stat: 'Marks inside 50', count: s.marksInside50, weight: 1, label: '1' },
      { stat: 'Free kick difference', count: frees, weight: 1, label: '1' },
      { stat: 'Hitouts', count: s.hitOuts, weight: 0.25, label: '¼' },
    ];
  if (k === 'mid')
    return [
      { stat: 'Inside 50s', count: s.inside50s, weight: 15, label: '15' },
      { stat: 'Clearances', count: s.clearances, weight: 20, label: '20' },
      { stat: 'Tackles', count: s.tackles, weight: 3, label: '3' },
      { stat: 'Free kick difference', count: frees, weight: 1, label: '1' },
      { stat: 'Hitouts', count: s.hitOuts, weight: 1.5, label: '1.5' },
    ];
  return [
    { stat: 'Rebound 50s', count: s.rebound50s, weight: 20, label: '20' },
    { stat: 'One-percenters', count: s.onePercenters, weight: 12, label: '12' },
    { stat: 'Marks', count: s.marks, weight: 1, label: '1' },
    { stat: 'Free kick difference', count: frees, weight: 2, label: '2' },
    { stat: 'Marks inside 50', count: s.marksInside50, weight: -4, label: '−4' },
    { stat: 'Hitouts', count: s.hitOuts, weight: -2 / 3, label: '−⅔' },
  ];
}
