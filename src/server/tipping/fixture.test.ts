import { describe, expect, it } from 'vitest';

import { tipSheetSeason } from './fixture';

type Client = NonNullable<Parameters<typeof tipSheetSeason>[1]>;
type Range = { gt?: Date; lt?: Date; lte?: Date };

/** The three queries the season helpers make, over a plain list of matches. */
function clientWith(rows: readonly { season: number; start: string }[]): Client {
  const matches = rows.map((row) => ({ season: row.season, start: new Date(row.start) }));
  const findFirst = async (args: {
    where?: { OR?: { startTimeUtc: Range }[]; season?: { lt: number }; startTimeUtc?: Range };
  }) => {
    const bySeason = [...matches].sort((a, b) => b.season - a.season);
    if (!args.where) return bySeason[0] ?? null;
    const { OR, season, startTimeUtc } = args.where;
    if (OR) return matches.find((match) => match.start > OR[0].startTimeUtc.gt!) ?? null;
    return (
      bySeason.find(
        (match) =>
          match.season < season!.lt &&
          match.start > startTimeUtc!.gt! &&
          match.start <= startTimeUtc!.lte!
      ) ?? null
    );
  };
  return { aflMatch: { findFirst } } as unknown as Client;
}

const GRAND_FINAL = { season: 2026, start: '2026-09-26T04:30:00.000Z' };

describe('tipSheetSeason', () => {
  it('stays on the season through the Grand Final and the days after it', async () => {
    const client = clientWith([GRAND_FINAL]);
    await expect(tipSheetSeason(new Date('2026-09-26T05:00:00Z'), client)).resolves.toBe(2026);
    await expect(tipSheetSeason(new Date('2026-10-05T00:00:00Z'), client)).resolves.toBe(2026);
  });

  it('moves to next season ten days after the last bounce', async () => {
    await expect(
      tipSheetSeason(new Date('2026-10-07T00:00:00Z'), clientWith([GRAND_FINAL]))
    ).resolves.toBe(2027);
  });

  it('is the season being played while matches are still to come', async () => {
    const client = clientWith([
      { season: 2026, start: '2026-08-01T04:30:00.000Z' },
      { season: 2026, start: '2026-08-08T04:30:00.000Z' },
    ]);
    await expect(tipSheetSeason(new Date('2026-08-03T00:00:00Z'), client)).resolves.toBe(2026);
  });
});
