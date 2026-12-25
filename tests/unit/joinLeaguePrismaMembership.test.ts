import type { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getAuthenticatedUserId: vi.fn(),
  findPrismaLeagueIdByInviteCode: vi.fn(),
  joinLeague: vi.fn(),
  checkJoinRateLimit: vi.fn(),
}));

vi.mock('@/lib/serverAuth', () => ({ getAuthenticatedUserId: mocks.getAuthenticatedUserId }));
vi.mock('@/lib/rateLimit', () => ({
  rateLimitConfigs: { heavy: {} },
  withRateLimit: () => mocks.checkJoinRateLimit,
}));
vi.mock('@/server/leagues/memberCommands', () => ({
  findPrismaLeagueIdByInviteCode: mocks.findPrismaLeagueIdByInviteCode,
  joinLeague: mocks.joinLeague,
}));

const JOINED = {
  ok: true as const,
  data: {
    member: {
      id: 'league-1_joining-user',
      leagueId: 'league-1',
      userId: 'joining-user',
      role: 'member' as const,
      teamName: 'New Team',
      joinedAt: '2026-09-30T00:00:00.000Z',
      isActive: true as const,
    },
    memberCount: 3,
    draftSlot: 3,
    league: {
      id: 'league-1',
      name: 'Prisma League',
      inviteCode: 'PRISMA12',
      draftDate: '2026-10-10T09:00:00.000Z',
    },
  },
};

describe('join league route membership authority', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    mocks.getAuthenticatedUserId.mockResolvedValue('joining-user');
    mocks.checkJoinRateLimit.mockResolvedValue({ success: true });
    mocks.findPrismaLeagueIdByInviteCode.mockResolvedValue(null);
    mocks.joinLeague.mockResolvedValue(JOINED);
  });

  it('rate-limits repeated invite code join attempts per signed-in user', async () => {
    mocks.checkJoinRateLimit.mockResolvedValueOnce({
      success: false,
      status: 429,
      headers: { 'Retry-After': '60' },
    });

    const { POST } = await import('@/app/api/leagues/join/route');
    const response = await POST(
      new Request('http://localhost/api/leagues/join', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code: 'GUESS123' }),
      }) as NextRequest
    );

    expect(response.status).toBe(429);
    expect(response.headers.get('Retry-After')).toBe('60');
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(mocks.findPrismaLeagueIdByInviteCode).not.toHaveBeenCalled();
  });

  it('says the problem is at our end, and lets nobody through, when the limiter is down', async () => {
    mocks.checkJoinRateLimit.mockResolvedValueOnce({
      success: false,
      status: 503,
      headers: { 'Retry-After': '5' },
    });

    const response = await join({ code: 'PRISMA12' });

    expect(response.status).toBe(503);
    expect(response.headers.get('Retry-After')).toBe('5');
    expect((await response.json()).error).toBe(
      'You have not joined the league. Something is wrong at our end. Try again shortly.'
    );
    expect(mocks.findPrismaLeagueIdByInviteCode).not.toHaveBeenCalled();
    expect(mocks.joinLeague).not.toHaveBeenCalled();
  });

  it('joins a Prisma league through the Prisma command without Firestore projection', async () => {
    mocks.findPrismaLeagueIdByInviteCode.mockResolvedValue('league-1');

    const response = await join({ code: 'prisma-12', teamName: 'New Team' });
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(mocks.findPrismaLeagueIdByInviteCode).toHaveBeenCalledWith('PRISMA12');
    expect(mocks.joinLeague).toHaveBeenCalledWith({
      leagueId: 'league-1',
      inviteCode: 'PRISMA12',
      userId: 'joining-user',
      teamName: 'New Team',
    });
    expect(body.data).toEqual({
      member: JOINED.data.member,
      league: {
        id: 'league-1',
        name: 'Prisma League',
        code: 'PRISMA12',
        draftDate: '2026-10-10T09:00:00.000Z',
      },
    });
  });

  it.each([
    ['league-full', 'League is full', 400],
    ['draft-started', 'League is no longer accepting new members', 400],
    [
      'competition-published',
      "This league's fixtures are already set, so it isn't taking new teams.",
      409,
    ],
    ['already-member', 'You are already in Prisma League.', 400],
    ['team-name-taken', 'Team name already taken', 400],
  ] as const)('reports the %s command refusal', async (code, message, status) => {
    mocks.findPrismaLeagueIdByInviteCode.mockResolvedValue('league-1');
    mocks.joinLeague.mockResolvedValue({ ok: false, code, message });

    const response = await join({ code: 'PRISMA12', teamName: 'New Team' });
    const body = await response.json();

    expect(response.status).toBe(status);
    expect(body).toMatchObject({ success: false, error: message });
    // Only someone already in the league learns its id.
    expect(body.leagueId).toBe(code === 'already-member' ? 'league-1' : undefined);
  });

  it('reports an unknown code as not found', async () => {
    const response = await join({ code: 'nope-1234', teamName: 'New Team' });
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({ success: false, error: 'League with code "NOPE1234" not found.' });
    expect(mocks.findPrismaLeagueIdByInviteCode).toHaveBeenCalledWith('NOPE1234');
    expect(mocks.joinLeague).not.toHaveBeenCalled();
  });

  it('reports a league that left Prisma mid-join as not found', async () => {
    mocks.findPrismaLeagueIdByInviteCode.mockResolvedValue('league-1');
    mocks.joinLeague.mockResolvedValue({
      ok: false,
      code: 'league-not-found',
      message: 'League not found.',
    });

    const response = await join({ code: 'PRISMA12', teamName: 'New Team' });
    const body = await response.json();

    expect(response.status).toBe(400);
    expect(body).toEqual({ success: false, error: 'League with code "PRISMA12" not found.' });
  });
});

async function join(body: unknown) {
  const { POST } = await import('../../src/app/api/leagues/join/route');
  return POST(
    new Request('https://statly.test/api/leagues/join', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }) as NextRequest
  );
}
