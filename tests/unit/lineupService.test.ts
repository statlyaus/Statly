import { describe, expect, it, vi } from 'vitest';

const { findLeague } = vi.hoisted(() => ({ findLeague: vi.fn() }));

vi.mock('@/lib/prisma', () => ({ prisma: { league: { findUnique: findLeague } } }));

import {
  isLineupPlayerLocked,
  resolveNextEditableRoundNumber,
  validateLineupSubmission,
  type LineupRoundSummary,
} from '@/server/leagues/lineupService';
import { DEFAULT_ACTIVE_LINEUP_SLOTS } from '@/server/leagues/lineupSettings';

describe('lineup service', () => {
  it('locks a player once their AFL game has started', () => {
    const now = new Date('2026-07-04T10:10:00.000Z');
    expect(isLineupPlayerLocked(new Date('2026-07-04T10:00:00.000Z'), now)).toBe(true);
    expect(isLineupPlayerLocked(new Date('2026-07-04T10:30:00.000Z'), now)).toBe(false);
  });

  it('rejects duplicate players and non-roster players without enforcing position eligibility', () => {
    const result = validateLineupSubmission({
      now: new Date('2026-07-04T10:00:00.000Z'),
      lineupSlots: DEFAULT_ACTIVE_LINEUP_SLOTS,
      rosterPlayers: [
        { playerId: 'p1', position: 'DEF' },
        { playerId: 'p2', position: 'FWD' },
      ],
      existingLockedPlayers: [],
      submittedPlayers: [
        { playerId: 'p1', slot: 'MID', slotIndex: 0 },
        { playerId: 'p1', slot: 'DEF', slotIndex: 0 },
        { playerId: 'p3', slot: 'FWD', slotIndex: 0 },
      ],
    });

    expect(result.ok).toBe(false);
    expect(result.errors).toEqual(
      expect.arrayContaining([
        expect.stringContaining('duplicate'),
        expect.stringContaining('no longer in your squad'),
      ])
    );
    expect(result.errors).not.toEqual(
      expect.arrayContaining([expect.stringContaining('eligible')])
    );
  });

  it('picks the next editable round from rounds the caller has already read', async () => {
    const summary = (round: number, lockState: LineupRoundSummary['lockState']) => ({
      round,
      aflRound: null,
      seasonYear: null,
      phase: 'REGULAR' as const,
      status: 'SCHEDULED' as const,
      startsAt: null,
      endsAt: null,
      lockAt: null,
      lockState,
    });

    await expect(
      resolveNextEditableRoundNumber('league-1', new Date(), [
        summary(3, 'LOCKED'),
        summary(4, 'NO_MATCHUP'),
        summary(5, 'PUBLISHED_PENDING'),
        summary(6, 'OPEN'),
      ])
    ).resolves.toBe(5);
    expect(findLeague).not.toHaveBeenCalled();
  });
});
