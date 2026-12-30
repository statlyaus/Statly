import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/prisma', () => ({ prisma: {} }));

import { draftRepository } from '@/server/draft/repository/DraftRepository';

describe('DraftRepository.toEventPick', () => {
  it('reports the persisted pick time, not the time of the replay', () => {
    const madeAt = new Date('2024-01-01T00:00:00.000Z');
    const pick = {
      id: 'pick-1',
      memberId: 'member-1',
      auto: false,
      madeAt,
      player: { id: 'player-1', name: 'Jordan Example', position: 'MID', club: 'SYD' },
      member: { user: { displayName: 'Robbie', email: 'robbie@example.com' } },
    } as never;

    const event = draftRepository.toEventPick(pick, 5, 1, 5);

    expect(event.madeAt).toBe('2024-01-01T00:00:00.000Z');
    expect(event.timestamp).toBe(madeAt.toISOString());
  });
});

describe('DraftRepository.getDraftAggregate', () => {
  it('reads each team without its logo, which every draft command would otherwise load', async () => {
    const findUnique = vi.fn().mockResolvedValue(null);

    await draftRepository.getDraftAggregate({ draft: { findUnique } } as never, 'draft-1');

    const { member } = findUnique.mock.calls[0]![0].include.orders.select;
    expect(member).toHaveProperty('select');
    expect(member.select).not.toHaveProperty('teamLogoUrl');
  });
});
