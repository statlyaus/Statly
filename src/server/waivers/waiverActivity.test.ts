import { expect, it, vi } from 'vitest';

const publishLeagueSystemMessage = vi.hoisted(() => vi.fn());
vi.mock('@/server/leagues/social/socialSystemEvents', () => ({ publishLeagueSystemMessage }));
vi.mock('@/lib/prisma', () => ({
  prisma: {
    teamAction: { findFirst: async () => ({ seasonId: 'season-1' }) },
    leagueMember: { findFirst: async () => ({ teamName: 'Cats' }) },
    player: { findUnique: async () => ({ name: 'Jordan Example' }) },
  },
}));

import { publishWaiverOutcome } from './waiverActivity';

it.each([
  ['The bid is over your budget.', 'failed: The bid is over your budget.'],
  ['The bid is over your budget', 'failed: The bid is over your budget.'],
  [undefined, 'failed.'],
])('ends a failed claim with one full stop (%s)', async (reason, ending) => {
  await publishWaiverOutcome({
    leagueId: 'league-1',
    type: 'waiver-failed',
    claim: { id: 'claim-1', userId: 'user-1', teamId: 'member-1', playerId: 'player-1' },
    reason,
  } as Parameters<typeof publishWaiverOutcome>[0]);

  expect(publishLeagueSystemMessage).toHaveBeenLastCalledWith(
    expect.objectContaining({ content: `Waiver claim by Cats for Jordan Example ${ending}` })
  );
});
