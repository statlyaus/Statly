import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/prisma', () => ({ prisma: {} }));

import { joinLeague } from '@/server/leagues/memberCommands';

const PUBLISHED = { competitionStatus: 'PENDING', competitionPublishedAt: new Date() };
const SETUP = { competitionStatus: 'SETUP', competitionPublishedAt: null };
const LIVE_DRAFT = {
  id: 'draft-1',
  status: 'LIVE',
  startedAt: new Date(),
  lobbyStatus: 'LIVE',
  _count: { picks: 1 },
};

/** A full two-team league: user-1 is in it and user-2 was removed from it. */
function clientFor({ settings = SETUP, drafts = [] }: { settings?: object; drafts?: object[] }) {
  const member = { teamName: 'Team', draftSlot: 1, isActive: true, status: 'ACTIVE' };
  const tx = {
    $executeRaw: vi.fn().mockResolvedValue(1),
    league: {
      findUnique: vi.fn().mockResolvedValue({
        id: 'league-1',
        name: 'Keepers League',
        inviteCode: 'NEWCODE2',
        settings: { maxTeams: 1, ...settings },
        members: [
          { ...member, id: 'm1', userId: 'user-1' },
          { ...member, id: 'm2', userId: 'user-2', isActive: false, status: 'REMOVED' },
        ],
        drafts,
      }),
    },
  };
  return { $transaction: (work: (t: typeof tx) => unknown) => work(tx) } as never;
}

describe('joinLeague refusals', () => {
  it.each([
    ['is open', {}],
    ['has a draft under way', { drafts: [LIVE_DRAFT] }],
    ['has its fixtures set', { settings: PUBLISHED }],
  ])('tells a member they are already in when the league %s', async (_label, league) => {
    const result = await joinLeague({ leagueId: 'league-1', userId: 'user-1' }, clientFor(league));

    expect(result).toEqual({
      ok: false,
      code: 'already-member',
      message: 'You are already in Keepers League.',
    });
  });

  it.each([
    ['draft-started', { drafts: [LIVE_DRAFT] }],
    ['competition-published', { settings: PUBLISHED }],
    ['league-full', {}],
  ])('gives a removed manager the %s reason, not already-member', async (code, league) => {
    const result = await joinLeague({ leagueId: 'league-1', userId: 'user-2' }, clientFor(league));

    expect(result).toMatchObject({ ok: false, code });
  });

  it('refuses a code that changed while the join waited for the league lock', async () => {
    const result = await joinLeague(
      { leagueId: 'league-1', userId: 'user-2', inviteCode: 'OLDCODE1' },
      clientFor({})
    );

    expect(result).toMatchObject({ ok: false, code: 'league-not-found' });
  });
});
