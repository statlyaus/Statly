import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  resolveCanonicalPlayerId: vi.fn(),
  getPoolPlayer: vi.fn(),
  loadCurrentInjuries: vi.fn(),
  collection: vi.fn(() => {
    throw new Error('player detail must not read Firestore');
  }),
}));

vi.mock('@/lib/firebaseAdmin', () => ({ adminDb: { collection: mocks.collection } }));
vi.mock('@/lib/prisma', () => ({ prisma: {} }));
vi.mock('@/lib/logger', () => ({ logger: { warn: vi.fn() } }));
vi.mock('@/server/injuries/injuryListReadModel', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/server/injuries/injuryListReadModel')>()),
  loadCurrentInjuries: mocks.loadCurrentInjuries,
}));
vi.mock('@/server/players/playerIdentityService', () => ({
  resolveCanonicalPlayerId: mocks.resolveCanonicalPlayerId,
}));
vi.mock('@/server/players/playerPoolReadModel', () => ({ getPoolPlayer: mocks.getPoolPlayer }));

import { getPlayerDetail } from '@/server/players/getPlayerDetail';

const walsh = { id: 'cuid-walsh', name: 'Sam Walsh', team: 'Carlton', stats: { goals: 3 } };

describe('getPlayerDetail', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.resolveCanonicalPlayerId.mockResolvedValue(null);
    mocks.getPoolPlayer.mockResolvedValue(null);
    mocks.loadCurrentInjuries.mockResolvedValue({ ok: false, reason: 'none' });
  });

  it('reads the canonical Prisma player with their stored season totals', async () => {
    mocks.resolveCanonicalPlayerId.mockResolvedValue('cuid-walsh');
    mocks.getPoolPlayer.mockResolvedValue(walsh);

    await expect(getPlayerDetail('legacy-walsh')).resolves.toEqual(walsh);
    expect(mocks.getPoolPlayer).toHaveBeenCalledWith('cuid-walsh');
    expect(mocks.collection).not.toHaveBeenCalled();
  });

  it.each([
    [
      'names a listed injury as the list words it',
      {
        ok: true,
        byPlayerId: new Map([['cuid-walsh', { injuryRaw: 'Knee', returnRaw: '6 weeks' }]]),
      },
      'Knee (6 weeks)',
    ],
    ['says a current list does not name him', { ok: true, byPlayerId: new Map() }, null],
    ['says nothing when the list is out of date', { ok: false, reason: 'stale' }, undefined],
  ])('%s', async (_, injuries, injury) => {
    mocks.resolveCanonicalPlayerId.mockResolvedValue('cuid-walsh');
    mocks.getPoolPlayer.mockResolvedValue(walsh);
    mocks.loadCurrentInjuries.mockResolvedValue(injuries);

    expect((await getPlayerDetail('cuid-walsh'))?.injury).toBe(injury);
  });

  it('still shows the player when the injury list cannot be read', async () => {
    mocks.resolveCanonicalPlayerId.mockResolvedValue('cuid-walsh');
    mocks.getPoolPlayer.mockResolvedValue(walsh);
    mocks.loadCurrentInjuries.mockRejectedValue(new Error('database unavailable'));

    await expect(getPlayerDetail('cuid-walsh')).resolves.toEqual(walsh);
  });

  it('never guesses a player from a name in the link', async () => {
    await expect(getPlayerDetail('Sam_Walsh')).resolves.toBeNull();
    await expect(getPlayerDetail('sam-walsh-carlton')).resolves.toBeNull();
    expect(mocks.getPoolPlayer).not.toHaveBeenCalled();
    expect(mocks.collection).not.toHaveBeenCalled();
  });
});
