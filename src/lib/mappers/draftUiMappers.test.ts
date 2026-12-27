import { describe, expect, it } from 'vitest';

import type { DraftParticipant, DraftPick, DraftState } from '@/types/draft';

import { toLivePickHeaderData } from './draftUiMappers';

describe('toLivePickHeaderData', () => {
  it('lists the participants and picks in the shape the header and feed show', () => {
    const draft = {
      id: 'draft-1',
      currentPick: 2,
      totalPicks: 20,
      round: 1,
      direction: 'forward',
      status: 'live',
      settings: { draftType: 'snake' },
    } as unknown as DraftState;
    const participants = [
      { id: 'm1', userId: 'u1', displayName: 'Ana', teamName: 'Aces', draftOrder: 1 },
    ] as unknown as DraftParticipant[];
    const picks = [
      {
        id: 'p1',
        overall: 1,
        round: 1,
        slot: 1,
        player: { id: 'pl1', name: 'Pat Player', position: 'MID', club: 'GEE', stats: {} },
        member: { id: 'm1', displayName: 'Ana', teamName: 'Aces', userId: 'u1' },
        auto: false,
        madeAt: new Date('2026-03-01T10:00:00.000Z'),
      },
    ] as unknown as DraftPick[];

    const header = toLivePickHeaderData(draft, participants, picks);

    expect(header.participants).toEqual([
      {
        slot: 1,
        member: { id: 'm1', userId: 'u1', displayName: 'Ana', email: '', teamName: 'Aces' },
      },
    ]);
    expect(header.picks).toEqual([
      {
        id: 'p1',
        overall: 1,
        round: 1,
        slot: 1,
        player: { id: 'pl1', name: 'Pat Player', position: 'MID', club: 'GEE' },
        member: { id: 'm1', displayName: 'Ana', teamName: 'Aces' },
        auto: false,
        madeAt: '2026-03-01T10:00:00.000Z',
      },
    ]);
  });
});
