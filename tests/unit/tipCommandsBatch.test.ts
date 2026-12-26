import { describe, expect, it, vi } from 'vitest';

import { saveTips } from '@/server/tipping/tipCommands';

describe('saveTips batched upsert', () => {
  it('writes multiple eligible tips in a single UNNEST query and preserves input order', async () => {
    const insertTips = vi.fn().mockResolvedValue([
      { matchUid: '2026-R1-GEE-HAW', pickedClub: 'Geelong', margin: null },
      { matchUid: '2026-R1-CAR-COL', pickedClub: 'Carlton', margin: 14 },
    ]);
    const queryRaw = vi.fn(async (query: unknown) =>
      // A tagged call is the account lock; the tips go in as one Prisma.sql value.
      Array.isArray(query) ? [{ displayName: 'Ann', email: 'ann@statly.local' }] : insertTips(query)
    );
    const userUpsert = vi.fn().mockResolvedValue({ id: 'user-1' });
    const txAflMatchFindMany = vi.fn().mockResolvedValue([]);

    const fakeClient = {
      aflMatch: {
        findMany: vi.fn().mockResolvedValue([
          {
            matchUid: '2026-R1-CAR-COL',
            season: 2026,
            roundNumber: 1,
            homeTeam: 'Carlton',
            awayTeam: 'Collingwood',
            venue: 'MCG',
            startTimeUtc: new Date('2099-03-19T08:30:00.000Z'),
            status: 'scheduled',
            lastUpdatedAt: new Date('2026-03-01T00:00:00.000Z'),
          },
          {
            matchUid: '2026-R1-GEE-HAW',
            season: 2026,
            roundNumber: 1,
            homeTeam: 'Geelong',
            awayTeam: 'Hawthorn',
            venue: 'GMHBA Stadium',
            startTimeUtc: new Date('2099-03-20T08:30:00.000Z'),
            status: 'scheduled',
            lastUpdatedAt: new Date('2026-03-01T00:00:00.000Z'),
          },
        ]),
      },
      tip: {
        findMany: vi.fn().mockResolvedValue([]),
      },
      $transaction: vi.fn(async (work: (tx: unknown) => Promise<unknown>) =>
        work({
          user: { upsert: userUpsert },
          $queryRaw: queryRaw,
          aflMatch: { findMany: txAflMatchFindMany },
        })
      ),
    };

    const result = await saveTips(
      {
        userId: 'user-1',
        season: 2026,
        round: 1,
        tips: [
          { matchUid: '2026-R1-CAR-COL', pickedClub: 'Carlton', margin: 14 },
          { matchUid: '2026-R1-GEE-HAW', pickedClub: 'Geelong', margin: null },
        ],
      },
      fakeClient as never
    );

    expect(insertTips).toHaveBeenCalledTimes(1);
    expect(txAflMatchFindMany).not.toHaveBeenCalled();
    expect(result).toEqual({
      ok: true,
      saved: [
        { matchUid: '2026-R1-CAR-COL', pickedClub: 'Carlton', margin: 14 },
        { matchUid: '2026-R1-GEE-HAW', pickedClub: 'Geelong', margin: null },
      ],
      refused: [],
    });
  });
});
