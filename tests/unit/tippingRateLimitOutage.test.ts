import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { check, command } = vi.hoisted(() => ({ check: vi.fn(), command: vi.fn() }));
vi.mock('@/lib/rateLimit', () => ({
  rateLimitConfigs: { api: {} },
  withRateLimit: () => check,
}));
vi.mock('@/lib/serverAuth', () => ({ getAuthenticatedUserId: async () => 'user-1' }));
vi.mock('@/server/tipping/gauntlet', () => ({
  loadGauntletView: command,
  saveGauntletPick: command,
}));
vi.mock('@/server/tipping/jokerCommands', () => ({
  clearJokerRound: command,
  setJokerRound: command,
}));
vi.mock('@/server/tipping/readModels', () => ({ loadTippingRound: command }));
vi.mock('@/server/tipping/tipReminders', () => ({ setTipReminders: command }));
vi.mock('@/server/tipping/tipCommands', () => ({ saveTips: command }));
vi.mock('@/server/tipping/compCommands', () => ({
  renameTippingMember: command,
  setOwnTippingTips: command,
  renewTippingComp: command,
}));

import { PATCH as rename } from '@/app/api/tipping/comps/[id]/members/me/route';
import { POST as renew } from '@/app/api/tipping/comps/[id]/renew/route';
import { PUT as gauntlet } from '@/app/api/tipping/gauntlet/route';
import { PUT as joker } from '@/app/api/tipping/joker/route';
import { PUT as reminders } from '@/app/api/tipping/reminders/route';
import { PUT as round } from '@/app/api/tipping/rounds/[season]/[round]/route';

const request = (method: string) =>
  new NextRequest('http://localhost/api/tipping', { method, body: '{}' });

describe.each([
  ['gauntlet', () => gauntlet(request('PUT'))],
  ['joker', () => joker(request('PUT'))],
  ['reminders', () => reminders(request('PUT'))],
  [
    'round',
    () => round(request('PUT'), { params: Promise.resolve({ season: '2026', round: '1' }) }),
  ],
  ['name', () => rename(request('PATCH'), { params: Promise.resolve({ id: 'comp-1' }) })],
  ['renew', () => renew(request('POST'), { params: Promise.resolve({ id: 'comp-1' }) })],
])('%s route refused by the rate limiter', (_name, send) => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('takes the blame and still blocks the request when the limiter is down', async () => {
    check.mockResolvedValue({ success: false, status: 503, headers: { 'Retry-After': '5' } });
    const response = await send();
    expect(response.status).toBe(503);
    expect(response.headers.get('Retry-After')).toBe('5');
    expect(await response.json()).toEqual({
      success: false,
      error: 'Something is wrong at our end. Try again shortly.',
    });
    expect(command).not.toHaveBeenCalled();
  });

  it('asks someone over the limit to wait', async () => {
    check.mockResolvedValue({ success: false, status: 429, headers: { 'Retry-After': '30' } });
    const response = await send();
    expect(response.status).toBe(429);
    expect((await response.json()).error).toMatch(/^Too many .*Wait a moment, then try again\.$/);
    expect(command).not.toHaveBeenCalled();
  });
});
