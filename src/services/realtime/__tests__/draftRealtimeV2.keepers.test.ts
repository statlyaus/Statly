import { describe, expect, it } from 'vitest';

import { DraftRealtimeV2EventEnvelopeSchema } from '@/services/realtime/draftRealtimeV2';
import { toDraftRealtimeV2ClientDelta } from '@/services/realtime/draftRealtimeV2Client';

describe('draftRealtimeV2 keeper start and completion envelopes', () => {
  it('parses draft:started with keeperPicksCount and returns null delta to force snapshot resync', () => {
    const parsed = DraftRealtimeV2EventEnvelopeSchema.parse({
      v: 2,
      kind: 'event',
      eventId: 'evt-1',
      draftId: 'draft-1',
      leagueId: 'league-1',
      sequence: 1,
      stateRevision: 1,
      occurredAt: '2026-03-01T10:00:00.000Z',
      event: 'draft:started',
      data: {
        event: {
          status: 'LIVE',
          schedulingVersion: 1,
          durationSeconds: 120,
          serverNow: '2026-03-01T10:00:00.000Z',
          pickStartedAt: '2026-03-01T10:00:00.000Z',
          pickDeadlineAt: '2026-03-01T10:02:00.000Z',
          pausedRemainingSeconds: null,
          keeperPicksCount: 4,
        },
      },
    });

    expect(toDraftRealtimeV2ClientDelta(parsed)).toBeNull();
  });

  it('parses KEEPERS_FILLED draft:completed and returns null delta to force snapshot resync', () => {
    const parsed = DraftRealtimeV2EventEnvelopeSchema.parse({
      v: 2,
      kind: 'event',
      eventId: 'evt-2',
      draftId: 'draft-1',
      leagueId: 'league-1',
      sequence: 1,
      stateRevision: 1,
      occurredAt: '2026-03-01T10:00:00.000Z',
      event: 'draft:completed',
      data: {
        event: {
          status: 'COMPLETED',
          reason: 'KEEPERS_FILLED',
          currentPick: 5,
          plannedTotalPicks: 4,
          schedulingVersion: 1,
          durationSeconds: 120,
          serverNow: '2026-03-01T10:00:00.000Z',
        },
      },
    });

    expect(toDraftRealtimeV2ClientDelta(parsed)).toBeNull();
  });
});
