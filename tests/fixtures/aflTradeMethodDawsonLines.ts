/**
 * Jordan Dawson's 2021 trade (Sydney to Adelaide) as trade story bundle 1e9e6025 (value lines 22cd0864)
 * values it: his line and the line of the pick Sydney received, each point as the trade page model
 * reads it. Copied by script from the bundle, not by hand; bundle f9d841e0 (live from 2026-11-26) holds
 * the same points. The method page's printed numbers are checked against these in
 * `afl-trade-method-explainer.test.ts`. Re-extract when a new bundle changes his trade.
 */

type Point = {
  readonly kind: 'trade' | 'season_end' | 'draft';
  readonly season: number;
  readonly produced: number;
  readonly expectedRemaining: number;
  readonly value: number;
};

export const DAWSON_BUNDLE_LINES: {
  readonly dawson: readonly Point[];
  readonly pick: readonly Point[];
} = {
  dawson: [
    { kind: 'trade', season: 2021, produced: 0, expectedRemaining: 68.169597, value: 68.169597 },
    {
      kind: 'season_end',
      season: 2022,
      produced: 20.941438,
      expectedRemaining: 75.468373,
      value: 96.40981,
    },
    {
      kind: 'draft',
      season: 2022,
      produced: 20.941438,
      expectedRemaining: 75.468373,
      value: 96.40981,
    },
    {
      kind: 'season_end',
      season: 2023,
      produced: 42.42107,
      expectedRemaining: 77.884904,
      value: 120.305974,
    },
    {
      kind: 'season_end',
      season: 2024,
      produced: 61.008066,
      expectedRemaining: 74.619411,
      value: 135.627476,
    },
    {
      kind: 'season_end',
      season: 2025,
      produced: 84.100587,
      expectedRemaining: 73.854106,
      value: 157.954693,
    },
    {
      kind: 'season_end',
      season: 2026,
      produced: 103.501634,
      expectedRemaining: 66.995459,
      value: 170.497093,
    },
  ],
  pick: [
    { kind: 'trade', season: 2021, produced: 0, expectedRemaining: 71.653048, value: 71.653048 },
    {
      kind: 'season_end',
      season: 2022,
      produced: 0,
      expectedRemaining: 71.653048,
      value: 71.653048,
    },
    { kind: 'draft', season: 2022, produced: 0, expectedRemaining: 59.248514, value: 59.248514 },
    {
      kind: 'season_end',
      season: 2023,
      produced: 7.727443,
      expectedRemaining: 78.679933,
      value: 86.407376,
    },
    {
      kind: 'season_end',
      season: 2024,
      produced: 21.823431,
      expectedRemaining: 90.096333,
      value: 111.919764,
    },
    {
      kind: 'season_end',
      season: 2025,
      produced: 32.969414,
      expectedRemaining: 84.112019,
      value: 117.081433,
    },
    {
      kind: 'season_end',
      season: 2026,
      produced: 45.176353,
      expectedRemaining: 85.143376,
      value: 130.319729,
    },
  ],
};
