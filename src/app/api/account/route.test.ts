import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getAuthenticatedUserId: vi.fn(),
  deleteUser: vi.fn(),
  firebaseAdminIsDisabled: vi.fn(() => false),
  isServerDevelopmentAuthEnabled: vi.fn(() => false),
  removeDeletedAccountFromLeague: vi.fn(),
  publishLeagueSystemMessage: vi.fn(),
  tx: {
    session: { deleteMany: vi.fn() },
    user: {
      findUnique: vi.fn(),
      delete: vi.fn(),
      update: vi.fn(),
      upsert: vi.fn(),
    },
    leagueMigrationSlot: { updateMany: vi.fn() },
    leagueMember: { updateMany: vi.fn() },
    league: { findMany: vi.fn(async (): Promise<Array<{ id: string }>> => []) },
    tippingComp: { findMany: vi.fn(async () => []), update: vi.fn(), delete: vi.fn() },
    tippingCompMember: { findFirst: vi.fn(), deleteMany: vi.fn(), updateMany: vi.fn() },
    tip: { deleteMany: vi.fn() },
    tippingCompTip: { deleteMany: vi.fn() },
    socialBlock: { deleteMany: vi.fn() },
    pushDevice: { deleteMany: vi.fn() },
    tippingJokerRound: { deleteMany: vi.fn() },
    tippingGauntletPick: { groupBy: vi.fn(async () => []), deleteMany: vi.fn() },
    tippingGauntletWinner: { updateMany: vi.fn() },
    $queryRaw: vi.fn(async (): Promise<Array<{ displayName: string; email: string }>> => []),
    $executeRaw: vi.fn(async () => 0),
  },
}));

vi.mock('@/lib/serverAuth', () => ({
  getAuthenticatedUserId: mocks.getAuthenticatedUserId,
}));

vi.mock('@/lib/firebaseAdmin', () => ({
  adminAuth: { deleteUser: mocks.deleteUser },
  firebaseAdminIsDisabled: mocks.firebaseAdminIsDisabled,
}));

vi.mock('@/lib/devAuth', () => ({
  DEVELOPMENT_AUTH_COOKIE: 'statly_dev_auth',
  DEVELOPMENT_AUTH_USER_ID: 'dev-user-1',
  isServerDevelopmentAuthEnabled: mocks.isServerDevelopmentAuthEnabled,
}));

vi.mock('@/server/leagues/memberCommands', () => ({
  removeDeletedAccountFromLeague: mocks.removeDeletedAccountFromLeague,
}));

vi.mock('@/server/leagues/social/socialSystemEvents', () => ({
  publishLeagueSystemMessage: mocks.publishLeagueSystemMessage,
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    user: {
      update: mocks.tx.user.update,
      upsert: mocks.tx.user.upsert,
    },
    $transaction: async <T>(fn: (tx: typeof mocks.tx) => Promise<T>) => fn(mocks.tx),
  },
}));

import { deletedAccountEmail } from '@/lib/externalUserEmail';
import { DELETE, PATCH } from './route';

describe('DELETE /api/account', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.firebaseAdminIsDisabled.mockReturnValue(false);
    mocks.isServerDevelopmentAuthEnabled.mockReturnValue(false);
  });

  it('returns 401 when the caller is not authenticated', async () => {
    mocks.getAuthenticatedUserId.mockResolvedValue(null);

    const request = new NextRequest('http://localhost/api/account?userId=spoofed-id', {
      method: 'DELETE',
    });
    const response = await DELETE(request);

    expect(response.status).toBe(401);
    expect(mocks.tx.session.deleteMany).not.toHaveBeenCalled();
    expect(mocks.deleteUser).not.toHaveBeenCalled();
  });

  it('hard-deletes a user without league history, deletes Firebase Auth user, and clears session cookie', async () => {
    mocks.getAuthenticatedUserId.mockResolvedValue('user-clean-1');
    mocks.tx.user.findUnique.mockResolvedValue({
      id: 'user-clean-1',
      _count: { leagues: 0, ownedLeagues: 0 },
    });

    const request = new NextRequest('http://localhost/api/account?userId=other-user', {
      method: 'DELETE',
    });
    const response = await DELETE(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body).toEqual({ ok: true });
    expect(mocks.tx.session.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'user-clean-1' },
    });
    expect(mocks.tx.user.delete).toHaveBeenCalledWith({
      where: { id: 'user-clean-1' },
    });
    expect(mocks.tx.user.update).not.toHaveBeenCalled();
    expect(mocks.deleteUser).toHaveBeenCalledWith('user-clean-1');
    expect(response.headers.get('set-cookie')).toContain('Max-Age=0');
  });

  it('anonymises user and removes league memberships when league history exists', async () => {
    mocks.getAuthenticatedUserId.mockResolvedValue('user-member-1');
    mocks.tx.user.findUnique.mockResolvedValue({
      id: 'user-member-1',
      _count: { leagues: 2, ownedLeagues: 1 },
    });

    const request = new NextRequest('http://localhost/api/account', { method: 'DELETE' });
    const response = await DELETE(request);

    expect(response.status).toBe(200);
    expect(mocks.tx.user.delete).not.toHaveBeenCalled();
    expect(mocks.tx.leagueMember.updateMany).toHaveBeenCalledWith({
      where: { userId: 'user-member-1' },
      data: expect.objectContaining({
        isActive: false,
        status: 'REMOVED',
        teamName: 'Deleted team',
        teamLogoUrl: null,
      }),
    });
    expect(mocks.tx.tippingGauntletPick.deleteMany).toHaveBeenCalledWith({
      where: { userId: 'user-member-1' },
    });
    expect(mocks.tx.user.update).toHaveBeenCalledWith({
      where: { id: 'user-member-1' },
      data: {
        email: 'deleted+user-member-1@deleted.statly.invalid',
        displayName: 'Deleted user',
        passwordHash: '',
        timeZone: 'UTC',
        tippingReminders: false,
      },
    });
    expect(mocks.deleteUser).toHaveBeenCalledWith('user-member-1');
  });

  it('refuses with 409 and the league named while a draft is under way', async () => {
    mocks.getAuthenticatedUserId.mockResolvedValue('user-drafting-1');
    mocks.tx.user.findUnique.mockResolvedValue({
      id: 'user-drafting-1',
      _count: { leagues: 1, ownedLeagues: 0 },
    });
    mocks.tx.league.findMany.mockResolvedValueOnce([{ id: 'league-1' }]);
    const message =
      'Your draft in Footy Mates is under way. You can delete your account once it finishes.';
    mocks.removeDeletedAccountFromLeague.mockResolvedValueOnce({
      ok: false,
      code: 'draft-running',
      message,
    });

    const response = await DELETE(
      new NextRequest('http://localhost/api/account', { method: 'DELETE' })
    );

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: message, code: 'draft-running' });
    expect(mocks.tx.user.update).not.toHaveBeenCalled();
    expect(mocks.deleteUser).not.toHaveBeenCalled();
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('deletes the account even when the post about the withdrawn fixture fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    mocks.getAuthenticatedUserId.mockResolvedValue('user-member-1');
    mocks.tx.user.findUnique.mockResolvedValue({
      id: 'user-member-1',
      _count: { leagues: 2, ownedLeagues: 0 },
    });
    mocks.tx.league.findMany.mockResolvedValueOnce([{ id: 'league-1' }, { id: 'league-2' }]);
    mocks.removeDeletedAccountFromLeague
      .mockResolvedValueOnce({
        ok: true,
        data: { fixtureWithdrawn: { memberId: 'member-1', at: new Date('2026-12-23T00:00:00Z') } },
      })
      .mockResolvedValueOnce({ ok: true, data: { fixtureWithdrawn: null } });
    mocks.publishLeagueSystemMessage.mockRejectedValue(new Error('database down'));

    const response = await DELETE(
      new NextRequest('http://localhost/api/account', { method: 'DELETE' })
    );

    expect(response.status).toBe(200);
    expect(mocks.publishLeagueSystemMessage).toHaveBeenCalledOnce();
    expect(mocks.publishLeagueSystemMessage).toHaveBeenCalledWith(
      expect.objectContaining({ leagueId: 'league-1' })
    );
    expect(mocks.deleteUser).toHaveBeenCalledWith('user-member-1');
    warn.mockRestore();
  });

  it('succeeds idempotently when Firebase Auth reports auth/user-not-found', async () => {
    mocks.getAuthenticatedUserId.mockResolvedValue('user-missing-fb');
    mocks.tx.user.findUnique.mockResolvedValue(null);
    mocks.deleteUser.mockRejectedValue({ code: 'auth/user-not-found' });

    const request = new NextRequest('http://localhost/api/account', { method: 'DELETE' });
    const response = await DELETE(request);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  it('says the sign-in is left when Firebase refuses, and keeps the session for a retry', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mocks.getAuthenticatedUserId.mockResolvedValue('user-clean-1');
    mocks.tx.user.findUnique.mockResolvedValue({
      id: 'user-clean-1',
      _count: { leagues: 0, ownedLeagues: 0 },
    });
    mocks.deleteUser.mockRejectedValueOnce({ code: 'auth/internal-error' });

    const response = await DELETE(
      new NextRequest('http://localhost/api/account', { method: 'DELETE' })
    );

    expect(response.status).toBe(502);
    expect(await response.json()).toMatchObject({ code: 'sign-in-remains' });
    expect(response.headers.get('set-cookie')).toBeNull();
    error.mockRestore();
  });
});

describe('PATCH /api/account', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 when unauthenticated', async () => {
    mocks.getAuthenticatedUserId.mockResolvedValue(null);
    const response = await PATCH(
      new NextRequest('http://localhost/api/account', {
        method: 'PATCH',
        body: JSON.stringify({ displayName: 'Robbo' }),
      })
    );
    expect(response.status).toBe(401);
  });

  it('validates displayName length and saves PostgreSQL User.displayName', async () => {
    mocks.getAuthenticatedUserId.mockResolvedValue('user-1');

    const tooShort = await PATCH(
      new NextRequest('http://localhost/api/account', {
        method: 'PATCH',
        body: JSON.stringify({ displayName: 'A' }),
      })
    );
    expect(tooShort.status).toBe(400);

    mocks.tx.$queryRaw.mockResolvedValueOnce([
      { displayName: 'Robbo', email: 'user-1@statly.local' },
    ]);
    mocks.tx.user.update.mockResolvedValue({ displayName: 'Robbo Coach' });
    const ok = await PATCH(
      new NextRequest('http://localhost/api/account', {
        method: 'PATCH',
        body: JSON.stringify({ displayName: '  Robbo Coach  ' }),
      })
    );
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ ok: true, displayName: 'Robbo Coach' });
    expect(mocks.tx.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { displayName: 'Robbo Coach' },
      select: { displayName: true },
    });
  });

  it('refuses a name for a deleted account and writes nothing', async () => {
    mocks.getAuthenticatedUserId.mockResolvedValue('user-1');
    mocks.tx.$queryRaw.mockResolvedValueOnce([
      { displayName: 'Deleted user', email: deletedAccountEmail('user-1') },
    ]);

    const response = await PATCH(
      new NextRequest('http://localhost/api/account', {
        method: 'PATCH',
        body: JSON.stringify({ displayName: 'Robbo Coach' }),
      })
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: 'This account has been deleted.',
      code: 'account-deleted',
    });
    expect(mocks.tx.user.update).not.toHaveBeenCalled();
    expect(mocks.tx.tippingCompMember.updateMany).not.toHaveBeenCalled();
  });

  it('rejects cross-origin requests and cookie-only requests without a same-origin header', async () => {
    mocks.getAuthenticatedUserId.mockResolvedValue('user-1');

    const crossOriginDelete = await DELETE(
      new NextRequest('https://fantasy.statly.com.au/api/account', {
        method: 'DELETE',
        headers: { origin: 'https://evil.example' },
      })
    );
    expect(crossOriginDelete.status).toBe(403);
    expect(mocks.tx.session.deleteMany).not.toHaveBeenCalled();

    const cookieOnlyDelete = await DELETE(
      new NextRequest('https://fantasy.statly.com.au/api/account', {
        method: 'DELETE',
        headers: { cookie: 'statly_session=legacy-cookie-value' },
      })
    );
    expect(cookieOnlyDelete.status).toBe(403);
    expect(mocks.tx.session.deleteMany).not.toHaveBeenCalled();

    const crossOriginPatch = await PATCH(
      new NextRequest('https://fantasy.statly.com.au/api/account', {
        method: 'PATCH',
        headers: { origin: 'https://evil.example' },
        body: JSON.stringify({ displayName: 'Hijacked' }),
      })
    );
    expect(crossOriginPatch.status).toBe(403);
    expect(mocks.tx.user.upsert).not.toHaveBeenCalled();
    expect(mocks.tx.user.update).not.toHaveBeenCalled();
  });
});
