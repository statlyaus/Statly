import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetAuthenticatedUserId = vi.fn();
const mockSwapDraftPicks = vi.fn();
const mockResetDraftPickTrades = vi.fn();

vi.mock('@/lib/serverAuth', () => ({
  getAuthenticatedUserId: (...args: unknown[]) => mockGetAuthenticatedUserId(...args),
}));

vi.mock('@/server/draft/draftPickTradeCommands', async () => {
  const actual = await vi.importActual<typeof import('@/server/draft/draftPickTradeCommands')>(
    '@/server/draft/draftPickTradeCommands'
  );
  return {
    ...actual,
    swapDraftPicks: (...args: unknown[]) => mockSwapDraftPicks(...args),
    resetDraftPickTrades: (...args: unknown[]) => mockResetDraftPickTrades(...args),
  };
});

import { DELETE, POST } from '@/app/api/leagues/[id]/draft/pick-trades/route';
import { DraftPickTradeError } from '@/server/draft/draftPickTradeCommands';

describe('/api/leagues/[id]/draft/pick-trades', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unauthenticated requests with 401', async () => {
    mockGetAuthenticatedUserId.mockResolvedValue(null);
    const req = new NextRequest('http://localhost/api/leagues/l1/draft/pick-trades', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    const res = await POST(req, { params: Promise.resolve({ id: 'l1' }) });
    expect(res.status).toBe(401);
  });

  it('validates body and forwards valid swap to swapDraftPicks', async () => {
    mockGetAuthenticatedUserId.mockResolvedValue('user-1');
    mockSwapDraftPicks.mockResolvedValue({
      pickOwnerships: [{ round: 1, originalSlot: 1, ownerMemberId: 'm2' }],
      totalRounds: 10,
    });

    const req = new NextRequest('http://localhost/api/leagues/l1/draft/pick-trades', {
      method: 'POST',
      body: JSON.stringify({
        draftId: 'draft-1',
        fromMemberId: 'm1',
        toMemberId: 'm2',
        fromPicks: [{ round: 1, originalSlot: 1 }],
        toPicks: [{ round: 2, originalSlot: 2 }],
      }),
    });
    const res = await POST(req, { params: Promise.resolve({ id: 'l1' }) });
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.data.pickOwnerships).toHaveLength(1);
    expect(mockSwapDraftPicks).toHaveBeenCalledWith({
      leagueId: 'l1',
      userId: 'user-1',
      draftId: 'draft-1',
      fromMemberId: 'm1',
      toMemberId: 'm2',
      fromPicks: [{ round: 1, originalSlot: 1 }],
      toPicks: [{ round: 2, originalSlot: 2 }],
    });
  });

  it('maps DraftPickTradeError status and code cleanly', async () => {
    mockGetAuthenticatedUserId.mockResolvedValue('user-1');
    mockSwapDraftPicks.mockRejectedValue(
      new DraftPickTradeError(
        'DRAFT_STARTED',
        "The draft has started, so picks can't be traded.",
        409
      )
    );

    const req = new NextRequest('http://localhost/api/leagues/l1/draft/pick-trades', {
      method: 'POST',
      body: JSON.stringify({
        draftId: 'draft-1',
        fromMemberId: 'm1',
        toMemberId: 'm2',
        fromPicks: [{ round: 1, originalSlot: 1 }],
        toPicks: [{ round: 2, originalSlot: 2 }],
      }),
    });
    const res = await POST(req, { params: Promise.resolve({ id: 'l1' }) });
    const json = await res.json();

    expect(res.status).toBe(409);
    expect(json.code).toBe('DRAFT_STARTED');
  });

  it('resets pre-draft pick swaps via DELETE with query draftId', async () => {
    mockGetAuthenticatedUserId.mockResolvedValue('user-1');
    mockResetDraftPickTrades.mockResolvedValue({ pickOwnerships: [], totalRounds: 10 });

    const req = new NextRequest(
      'http://localhost/api/leagues/l1/draft/pick-trades?draftId=draft-1',
      { method: 'DELETE' }
    );
    const res = await DELETE(req, { params: Promise.resolve({ id: 'l1' }) });
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.data.pickOwnerships).toEqual([]);
    expect(mockResetDraftPickTrades).toHaveBeenCalledWith({
      leagueId: 'l1',
      userId: 'user-1',
      draftId: 'draft-1',
    });
  });
});
