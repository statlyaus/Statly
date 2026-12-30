import { describe, expect, it, vi } from 'vitest';

import { activeSeasonDraftWhere } from '@/server/draft/activeSeasonDraft';

import { currentFixtureRoundWhere } from './activeSeason';
import { computeBloodsuckerWindow } from './bloodsuckerWindow';
import { transactionsClosedResponse } from './transactionsClosedResponse';
import { getTransactionWindow, getTransactionWindows } from './transactionWindow';

const HOUR = 60 * 60 * 1000;
const DRAFTED_AT = new Date('2026-03-01T02:00:00.000Z');
const after = (hours: number) => new Date(DRAFTED_AT.getTime() + hours * HOUR);

function dbWithDraft(
  draft: Record<string, unknown> | null,
  roundOne: unknown = null,
  /** The BLOODSUCKER_WINDOW_CLOSED audit row, once the auto-fill has run. */
  closeAudit: unknown = null
) {
  return {
    draft: { findFirst: vi.fn().mockResolvedValue(draft) },
    leagueCompetitionRound: { findFirst: vi.fn().mockResolvedValue(roundOne) },
    leagueCompetitionAudit: { findFirst: vi.fn().mockResolvedValue(closeAudit) },
  };
}

function bloodsuckerDraft(
  overrides: { member?: unknown; competitionRulesVersion?: number; timeZone?: string } = {}
) {
  return {
    id: 'draft-1',
    status: 'COMPLETED',
    completedAt: DRAFTED_AT,
    seasonId: 'season-1',
    league: {
      settings: {
        leagueFormat: 'BLOODSUCKER',
        competitionRulesVersion: overrides.competitionRulesVersion ?? 0,
        ...(overrides.timeZone ? { timeZone: overrides.timeZone } : {}),
        bloodsuckerMember:
          'member' in overrides
            ? overrides.member
            : { id: 'bloodsucker', isActive: true, status: 'ACTIVE' },
      },
    },
  };
}

describe('computeBloodsuckerWindow', () => {
  it('runs 24 hours from the draft when round 1 is a week away', () => {
    expect(
      computeBloodsuckerWindow({ completedAt: DRAFTED_AT, roundOneFirstLockAt: after(7 * 24) })
    ).toEqual({ opensAt: DRAFTED_AT, closesAt: after(24), skipped: false });
  });

  it('runs 24 hours when round 1 has no lock time yet', () => {
    expect(
      computeBloodsuckerWindow({ completedAt: DRAFTED_AT, roundOneFirstLockAt: null }).closesAt
    ).toEqual(after(24));
  });

  it('ends 8 hours after a draft that finishes 10 hours before round 1', () => {
    expect(
      computeBloodsuckerWindow({ completedAt: DRAFTED_AT, roundOneFirstLockAt: after(10) })
    ).toEqual({ opensAt: DRAFTED_AT, closesAt: after(8), skipped: false });
  });

  it('keeps a window of exactly one hour', () => {
    expect(
      computeBloodsuckerWindow({ completedAt: DRAFTED_AT, roundOneFirstLockAt: after(3) })
    ).toEqual({ opensAt: DRAFTED_AT, closesAt: after(1), skipped: false });
  });

  it.each([2.9, 1, -5])('skips the window when round 1 locks %s hours after the draft', (hours) => {
    expect(
      computeBloodsuckerWindow({ completedAt: DRAFTED_AT, roundOneFirstLockAt: after(hours) })
    ).toEqual({ opensAt: DRAFTED_AT, closesAt: DRAFTED_AT, skipped: true });
  });
});

describe('getTransactionWindow', () => {
  it('opens transactions once the league draft is COMPLETED', async () => {
    const db = dbWithDraft({ status: 'COMPLETED' });

    await expect(getTransactionWindow('league-1', db as never)).resolves.toEqual({ open: true });
    expect(db.draft.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: activeSeasonDraftWhere('league-1') })
    );
    expect(db.leagueCompetitionRound.findFirst).not.toHaveBeenCalled();
  });

  it.each(['SCHEDULED', 'LIVE', 'PAUSED'])(
    'keeps transactions closed while the draft is %s',
    async (status) => {
      await expect(
        getTransactionWindow('league-1', dbWithDraft({ status }) as never)
      ).resolves.toEqual({
        open: false,
        code: 'DRAFT_NOT_COMPLETE',
        reason: 'Adds, waiver claims and trades open once the league draft is complete.',
      });
    }
  );

  it('keeps transactions closed when the league has no draft', async () => {
    await expect(
      getTransactionWindow('league-1', dbWithDraft(null) as never)
    ).resolves.toMatchObject({ open: false, code: 'DRAFT_NOT_COMPLETE' });
  });

  it('closes transactions once every round of the season is final', async () => {
    const db = dbWithDraft({
      status: 'COMPLETED',
      league: { settings: { competitionStatus: 'COMPLETE' } },
    });

    await expect(getTransactionWindow('league-1', db as never)).resolves.toEqual({
      open: false,
      code: 'SEASON_COMPLETE',
      reason: 'This season is over. Adds, drops, waiver claims and trades open again next season.',
    });
  });

  describe('in a Bloodsucker league', () => {
    it('refuses every other member during the window, with the close time', async () => {
      const window = await getTransactionWindow(
        'league-1',
        dbWithDraft(bloodsuckerDraft()) as never,
        {
          memberId: 'rival',
          now: after(23),
        }
      );

      expect(window).toMatchObject({
        open: false,
        code: 'BLOODSUCKER_WINDOW_OPEN',
        closesAt: after(24).toISOString(),
        // 2 am UTC on 2 March is 1 pm in Melbourne (daylight saving). Punctuation varies by ICU version.
        reason: expect.stringMatching(
          /^The Bloodsucker has first pick of free agents until Mon,? 2 Mar,? 1:00\spm AEDT\. Adds, drops, waiver claims and trades open then\.$/
        ),
      });
    });

    it('formats the window close time in the league configured time zone', async () => {
      const window = await getTransactionWindow(
        'league-1',
        dbWithDraft(bloodsuckerDraft({ timeZone: 'Australia/Perth' })) as never,
        {
          memberId: 'rival',
          now: after(23),
        }
      );

      expect(window).toMatchObject({
        open: false,
        code: 'BLOODSUCKER_WINDOW_OPEN',
        closesAt: after(24).toISOString(),
        // 2 am UTC on 2 March is 10 am in Perth (AWST, UTC+8).
        reason: expect.stringMatching(
          /^The Bloodsucker has first pick of free agents until Mon,? 2 Mar,? 10:00\sam AWST\. Adds, drops, waiver claims and trades open then\.$/
        ),
      });
    });

    it('refuses a caller with no member during the window', async () => {
      await expect(
        getTransactionWindow('league-1', dbWithDraft(bloodsuckerDraft()) as never, {
          now: after(1),
        })
      ).resolves.toMatchObject({ open: false, code: 'BLOODSUCKER_WINDOW_OPEN' });
    });

    it('lets the Bloodsucker through and marks the window exclusive', async () => {
      await expect(
        getTransactionWindow('league-1', dbWithDraft(bloodsuckerDraft()) as never, {
          memberId: 'bloodsucker',
          now: after(1),
        })
      ).resolves.toEqual({ open: true, bloodsuckerExclusive: true });
    });

    it('stays closed to the others at the close time until the auto-fill has run (#1355)', async () => {
      const db = dbWithDraft(bloodsuckerDraft());
      await expect(
        getTransactionWindow('league-1', db as never, { memberId: 'rival', now: after(24) })
      ).resolves.toEqual({
        open: false,
        code: 'BLOODSUCKER_AUTO_FILL_PENDING',
        reason:
          "The Bloodsucker's window has closed and its empty roster spots are being filled. Adds, drops, waiver claims and trades open in a few minutes.",
      });
      expect(db.leagueCompetitionAudit.findFirst).toHaveBeenCalledWith({
        where: {
          leagueId: 'league-1',
          eventType: 'BLOODSUCKER_WINDOW_CLOSED',
          createdAt: { gte: DRAFTED_AT },
        },
        select: { id: true },
      });
      // The Bloodsucker is not refused, and is no longer exempt from waiver holds.
      await expect(
        getTransactionWindow('league-1', db as never, { memberId: 'bloodsucker', now: after(24) })
      ).resolves.toEqual({ open: true });
    });

    it('opens to everyone once the auto-fill has run', async () => {
      const db = dbWithDraft(bloodsuckerDraft(), null, { id: 'audit-1' });
      await expect(
        getTransactionWindow('league-1', db as never, { memberId: 'rival', now: after(24) })
      ).resolves.toEqual({ open: true });
    });

    it('opens an hour after the close time even if the auto-fill never ran', async () => {
      const db = dbWithDraft(bloodsuckerDraft());
      await expect(
        getTransactionWindow('league-1', db as never, { memberId: 'rival', now: after(24.99) })
      ).resolves.toMatchObject({ open: false, code: 'BLOODSUCKER_AUTO_FILL_PENDING' });
      await expect(
        getTransactionWindow('league-1', db as never, { memberId: 'rival', now: after(25) })
      ).resolves.toEqual({ open: true });
    });

    it('closes 2 hours before round 1 of the published fixture', async () => {
      const db = dbWithDraft(bloodsuckerDraft({ competitionRulesVersion: 3 }), {
        startsAt: after(10),
        fallbackLockAt: null,
      });

      await expect(
        getTransactionWindow('league-1', db as never, { memberId: 'rival', now: after(7) })
      ).resolves.toMatchObject({
        code: 'BLOODSUCKER_WINDOW_OPEN',
        closesAt: after(8).toISOString(),
      });
      await expect(
        getTransactionWindow('league-1', db as never, { memberId: 'rival', now: after(8) })
      ).resolves.toMatchObject({ open: false, code: 'BLOODSUCKER_AUTO_FILL_PENDING' });
      expect(db.leagueCompetitionRound.findFirst).toHaveBeenCalledWith({
        where: {
          ...currentFixtureRoundWhere({
            leagueId: 'league-1',
            seasonId: 'season-1',
            fixtureVersion: 3,
          }),
          round: 1,
        },
        select: { startsAt: true, fallbackLockAt: true },
      });
    });

    it('has no window when the draft finishes within 3 hours of round 1, only the wait for the fill', async () => {
      const roundOne = { startsAt: after(2), fallbackLockAt: null };
      const draft = bloodsuckerDraft({ competitionRulesVersion: 1 });

      await expect(
        getTransactionWindow('league-1', dbWithDraft(draft, roundOne) as never, {
          memberId: 'rival',
          now: DRAFTED_AT,
        })
      ).resolves.toMatchObject({ open: false, code: 'BLOODSUCKER_AUTO_FILL_PENDING' });
      await expect(
        getTransactionWindow('league-1', dbWithDraft(draft, roundOne, { id: 'audit-1' }) as never, {
          memberId: 'rival',
          now: DRAFTED_AT,
        })
      ).resolves.toEqual({ open: true });
    });

    it.each([null, { id: 'bloodsucker', isActive: false, status: 'LEFT' }])(
      'has no window without an active Bloodsucker (%j)',
      async (member) => {
        await expect(
          getTransactionWindow('league-1', dbWithDraft(bloodsuckerDraft({ member })) as never, {
            memberId: 'rival',
            now: after(1),
          })
        ).resolves.toEqual({ open: true });
      }
    );
  });
});

describe('transactionsClosedResponse', () => {
  it('answers 409 with the reason and code', async () => {
    const response = transactionsClosedResponse({
      open: false,
      code: 'DRAFT_NOT_COMPLETE',
      reason: 'Adds, waiver claims and trades open once the league draft is complete.',
    });

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({
      error: 'Adds, waiver claims and trades open once the league draft is complete.',
      code: 'DRAFT_NOT_COMPLETE',
    });
  });

  it('adds the close time for a Bloodsucker window', async () => {
    const response = transactionsClosedResponse({
      open: false,
      code: 'BLOODSUCKER_WINDOW_OPEN',
      reason: 'Closed.',
      closesAt: '2026-03-02T02:00:00.000Z',
    });

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({
      error: 'Closed.',
      code: 'BLOODSUCKER_WINDOW_OPEN',
      closesAt: '2026-03-02T02:00:00.000Z',
    });
  });
});

describe('getTransactionWindows', () => {
  it('answers for each league as getTransactionWindow does, in one read of each table', async () => {
    const rows = [
      { ...bloodsuckerDraft({ competitionRulesVersion: 3 }), leagueId: 'open-window' },
      { ...bloodsuckerDraft(), leagueId: 'filled', completedAt: after(-20) },
      { ...bloodsuckerDraft(), leagueId: 'unfilled', completedAt: after(-20) },
      { id: 'd', status: 'COMPLETED', seasonId: 's', leagueId: 'plain' },
      { id: 'd', status: 'LIVE', seasonId: 's', leagueId: 'drafting' },
    ];
    const db = {
      draft: { findMany: vi.fn().mockResolvedValue(rows) },
      leagueCompetitionRound: {
        findMany: vi
          .fn()
          .mockResolvedValue([
            { leagueId: 'open-window', startsAt: after(10), fallbackLockAt: null },
          ]),
      },
      leagueCompetitionAudit: { findMany: vi.fn().mockResolvedValue([{ leagueId: 'filled' }]) },
    };
    const leagueIds = [...rows.map((row) => row.leagueId), 'no-draft'];

    const windows = await getTransactionWindows(
      leagueIds.map((leagueId) => ({ leagueId, memberId: 'rival' })),
      db as never,
      after(4.5)
    );

    expect(leagueIds.map((id) => windows.get(id))).toEqual([
      expect.objectContaining({
        code: 'BLOODSUCKER_WINDOW_OPEN',
        closesAt: after(8).toISOString(),
      }),
      { open: true },
      expect.objectContaining({ code: 'BLOODSUCKER_AUTO_FILL_PENDING' }),
      { open: true },
      expect.objectContaining({ code: 'DRAFT_NOT_COMPLETE' }),
      expect.objectContaining({ code: 'DRAFT_NOT_COMPLETE' }),
    ]);
    expect(db.draft.findMany).toHaveBeenCalledTimes(1);
    expect(db.leagueCompetitionRound.findMany).toHaveBeenCalledTimes(1);
    expect(db.leagueCompetitionAudit.findMany).toHaveBeenCalledTimes(1);
  });
});
