import { describe, expect, it, vi } from 'vitest';

const member = (id: string, teamName: string, displayName: string) => ({
  id,
  userId: `user-${id}`,
  teamName,
  draftSlot: null,
  joinedAt: new Date('2026-01-01T00:00:00Z'),
  isActive: true,
  user: { id: `user-${id}`, email: '', displayName, timeZone: null },
});

const tx = vi.hoisted(() => ({
  $queryRaw: vi.fn().mockResolvedValue([]),
  league: { findUnique: vi.fn(), update: vi.fn() },
  leagueSettings: { update: vi.fn() },
  draft: { findFirst: vi.fn().mockResolvedValue(null), create: vi.fn() },
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    player: { count: vi.fn().mockResolvedValue(600) },
    $transaction: vi.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
  },
}));
vi.mock('@/lib/serverAuth', () => ({
  getAuthenticatedUserId: vi.fn().mockResolvedValue('user-a'),
}));
vi.mock('@/server/leagues/membership', () => ({
  canManageLeague: vi.fn().mockResolvedValue(true),
}));
vi.mock('@/lib/firebaseAdmin', () => ({ adminDb: { collection: vi.fn() } }));
vi.mock('@/server/queue/draftQueue', () => ({ scheduleDraftStart: vi.fn() }));
vi.mock('@/server/draft/draftOrderWriter', () => ({ writeDraftOrder: vi.fn() }));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

function arrangeLeague() {
  const members = [
    member('a', 'Alpha FC', 'Ann'),
    member('b', 'Beta FC', 'Ben'),
    member('c', 'Gamma FC', 'Cat'),
    member('d', 'Delta FC', 'Dan'),
  ];
  tx.league.findUnique.mockResolvedValue({
    id: 'league-1',
    name: 'League',
    activeSeasonId: 'season-1',
    categoriesJson: ['goals'],
    settings: { id: 'settings-1', leagueFormat: 'STANDARD' },
    members,
  });
  tx.leagueSettings.update.mockResolvedValue({ startAt: null });
  tx.draft.create.mockResolvedValue({
    id: 'draft-1',
    status: 'SCHEDULED',
    createdAt: new Date('2026-01-02T00:00:00Z'),
    currentPick: 1,
    round: 1,
    remindersEnabled: true,
  });
}

async function postDraft(extra: Record<string, unknown> = {}) {
  const { POST } = await import('@/app/api/drafts/route');
  return POST({
    json: vi.fn().mockResolvedValue({
      leagueId: 'league-1',
      name: 'League draft',
      leagueSize: 12,
      draftType: 'snake',
      timePerPick: 60,
      pickOrder: 'manual',
      ...extra,
    }),
  } as never);
}

describe('league draft create response', () => {
  it("lists the league's teams by slot, with no standalone-draft leftovers", async () => {
    arrangeLeague();
    const response = await postDraft();
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.data.teamCount).toBe(4);
    expect(body.data.participants).toHaveLength(4);
    expect(body.data.participants[0]).toEqual(
      expect.objectContaining({ slot: 1, teamName: expect.any(String) })
    );
    const text = JSON.stringify(body);
    expect(text).not.toContain('You (Admin)');
    expect(text).not.toContain('CPU Team');
    expect(body.data).not.toHaveProperty('yourSlot');
    expect(body.data).not.toHaveProperty('adminPrivileges');
  });

  it.each([
    [{}, true],
    [{ enableReminders: true }, true],
    [{ enableReminders: false }, false],
  ])("stores the commissioner's reminder choice %j on the draft", async (extra, stored) => {
    arrangeLeague();
    tx.draft.create.mockClear();

    const response = await postDraft(extra);

    expect(response.status).toBe(201);
    expect(tx.draft.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ remindersEnabled: stored }),
    });
  });

  it.each([
    ['without a start time', {}],
    ['with a start time', { scheduledTime: '2027-03-01T19:30', timeZone: 'Australia/Melbourne' }],
  ])('leaves a new draft unstarted %s, so members can still join', async (_label, extra) => {
    arrangeLeague();
    tx.draft.create.mockClear();

    const response = await postDraft(extra);

    expect(response.status).toBe(201);
    const { data } = tx.draft.create.mock.calls[0][0];
    expect(data.status).toBe('SCHEDULED');
    expect(data.startedAt ?? null).toBeNull();
  });
});
