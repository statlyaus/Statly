import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fetchMock = vi.hoisted(() => vi.fn());
vi.mock('@/lib/authenticatedFetch', () => ({
  authenticatedFetch: fetchMock,
}));

import {
  leagueJoinUrl,
  STATLY_AFL_TRADES_URL,
  STATLY_FANTASY_ORIGIN,
  STATLY_PUBLIC_ORIGIN,
  STATLY_TIPPING_ORIGIN,
  tippingCompInviteUrl,
} from '@/lib/statlyOrigins';
import {
  createTippingComp,
  joinTippingComp,
  leaveTippingComp,
  removeTippingCompMember,
  renewTippingComp,
  rotateTippingCompInvite,
  saveAccountName,
  saveGauntletPick,
  saveRoundTips,
  updateTippingComp,
} from '@/lib/tippingClient';

describe('statlyOrigins', () => {
  it('exposes canonical product origins and encoded invite URL builders', () => {
    expect(STATLY_PUBLIC_ORIGIN).toBe('https://statly.com.au');
    expect(STATLY_FANTASY_ORIGIN).toBe('https://fantasy.statly.com.au');
    expect(STATLY_TIPPING_ORIGIN).toBe('https://tipping.statly.com.au');
    expect(STATLY_AFL_TRADES_URL).toBe('https://statly.com.au/afl');
    expect(leagueJoinUrl('AB&C 12')).toBe(
      'https://fantasy.statly.com.au/leagues/join?code=AB%26C%2012'
    );
    expect(tippingCompInviteUrl('ABCD1234')).toBe(
      'https://tipping.statly.com.au/tipping/comps?code=ABCD1234'
    );
  });
});

describe('tippingClient', () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  it('sends typed requests and unwraps successful payloads', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, data: { id: 'comp-1' } }),
    });
    const joined = await joinTippingComp({ code: 'ABCD1234', displayName: 'Rob' });
    expect(joined).toEqual({ ok: true, data: { id: 'comp-1' } });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/tipping/comps/join',
      expect.objectContaining({ method: 'POST' })
    );

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, data: { id: 'comp-2' } }),
    });
    const created = await createTippingComp({
      name: 'Office',
      displayName: 'Rob',
      missedTip: 'AWAY',
      perfectRoundBonus: 1,
    });
    expect(created).toEqual({ ok: true, data: { id: 'comp-2' } });

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, data: { saved: [], refused: [], round: null } }),
    });
    const saved = await saveRoundTips({
      season: 2026,
      round: 1,
      tips: [{ matchUid: 'm-1', pickedClub: 'Carlton', margin: 12 }],
    });
    expect(saved.ok).toBe(true);
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/tipping/rounds/2026/1',
      expect.objectContaining({ method: 'PUT' })
    );
  });

  it('normalizes API errors and network failures across comp mutations', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      json: async () => ({ success: false, error: 'Code expired.' }),
    });
    expect(await updateTippingComp('comp-1', { name: 'New' })).toEqual({
      ok: false,
      error: 'Code expired.',
    });

    const alreadyIn = { error: 'You are already in it.', code: 'already-member', compId: 'comp-1' };
    fetchMock.mockResolvedValueOnce({
      ok: false,
      json: async () => ({ success: false, ...alreadyIn }),
    });
    expect(await joinTippingComp({ code: 'ABCD1234', displayName: 'Rob' })).toEqual({
      ok: false,
      ...alreadyIn,
    });

    fetchMock.mockRejectedValueOnce(new Error('offline'));
    expect(await rotateTippingCompInvite('comp-1')).toEqual({
      ok: false,
      error: 'Check your connection and try again.',
    });

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, data: { ok: true } }),
    });
    expect((await removeTippingCompMember('comp-1', 'u/2')).ok).toBe(true);
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/tipping/comps/comp-1/members/u%2F2',
      expect.objectContaining({ method: 'DELETE' })
    );

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, data: { ok: true } }),
    });
    expect((await leaveTippingComp('comp-1')).ok).toBe(true);

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, data: { id: 'comp-2', season: 2027, created: true } }),
    });
    expect(await renewTippingComp('comp/1', { name: 'Office 2027' })).toEqual({
      ok: true,
      data: { id: 'comp-2', season: 2027, created: true },
    });
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/tipping/comps/comp%2F1/renew',
      expect.objectContaining({ method: 'POST', body: JSON.stringify({ name: 'Office 2027' }) })
    );
  });
});

describe('who a failed request blames', () => {
  const tips = { season: 2026, round: 1, tips: [] };
  const comp = {
    name: 'Office',
    displayName: 'Rob',
    missedTip: 'AWAY',
    perfectRoundBonus: 0,
  } as const;
  const noMessage = {
    ok: false,
    status: 500,
    json: async () => {
      throw new SyntaxError('Unexpected token <');
    },
  };

  beforeEach(() => {
    fetchMock.mockReset();
  });

  it.each([
    ['joining', () => joinTippingComp({ code: 'ABCD1234', displayName: 'Rob' }), ''],
    ['saving tips', () => saveRoundTips(tips), 'Nothing changed. '],
    ['starting a comp', () => createTippingComp(comp), 'Nothing was saved. '],
    ['renewing', () => renewTippingComp('comp-1'), 'Nothing was saved. '],
    ['saving a name', () => saveAccountName('Rob'), ''],
  ])(
    '%s: says it is our problem when the server fails without a message',
    async (_, send, lead) => {
      fetchMock.mockResolvedValueOnce(noMessage);
      expect(await send()).toMatchObject({
        ok: false,
        error: `${lead}Something is wrong at our end. Try again shortly.`,
      });
    }
  );

  it('mentions the connection only when no answer came back, and keeps a server message', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    expect(await saveRoundTips(tips)).toEqual({
      ok: false,
      error: 'Check your connection and try again.',
    });
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 503,
      json: async () => ({ success: false, error: 'Tipping is closed for repairs.' }),
    });
    expect(await saveRoundTips(tips)).toMatchObject({ error: 'Tipping is closed for repairs.' });
  });
});

describe('Gauntlet requests', () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  it('sends the pick and passes the refusal code on', async () => {
    const pick = { season: 2026, round: 6, matchUid: 'm-1', pickedClub: 'Carlton' };
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, data: { saved: pick } }),
    });
    expect(await saveGauntletPick(pick)).toEqual({ ok: true, data: { saved: pick } });
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/tipping/gauntlet',
      expect.objectContaining({ method: 'PUT', body: JSON.stringify(pick) })
    );

    fetchMock.mockResolvedValueOnce({
      ok: false,
      json: async () => ({ success: false, error: 'Add your name first.', code: 'name-required' }),
    });
    expect(await saveGauntletPick(pick)).toEqual({
      ok: false,
      error: 'Add your name first.',
      code: 'name-required',
    });
  });

  it('saves the name through the account endpoint, whose errors have their own shape', async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true }) });
    expect((await saveAccountName('Sam B')).ok).toBe(true);
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/account',
      expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ displayName: 'Sam B' }) })
    );

    fetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({ error: 'Too short.' }) });
    expect(await saveAccountName('S')).toEqual({ ok: false, error: 'Too short.' });

    fetchMock.mockRejectedValueOnce(new Error('offline'));
    expect((await saveAccountName('Sam B')).ok).toBe(false);
  });
});

describe('tipping page data-layer boundaries', () => {
  it.each([
    'src/app/(tipping)/tipping/hub/page.tsx',
    'src/app/(tipping)/tipping/comps/page.tsx',
    'src/app/(tipping)/tipping/comps/[id]/page.tsx',
    'src/app/(tipping)/tipping/play/page.tsx',
  ])(
    '%s delegates data access to src/server/tipping instead of importing prisma directly',
    (file) => {
      const source = readFileSync(join(process.cwd(), file), 'utf8');
      expect(source).not.toContain("from '@/lib/prisma'");
    }
  );
});
