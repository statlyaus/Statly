import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import type { DraftOutboxEventRecord } from '@/server/draft/domain/draftTypes';
import { buildDraftRealtimeV2Envelope } from '@/server/draft/services/DraftRealtimeEnvelopeService';
import type { CanonicalLiveDraftState } from '@/services/realtime/draftStateWire';
import { parseAndValidateEnvelope } from '@/services/realtime/pubsub';

const serverNow = '2026-08-01T10:00:00.000Z';
const deadlineAt = '2026-08-01T10:01:30.000Z';
const at = new Date(serverNow);
const base = { schedulingVersion: 7, durationSeconds: 90, serverNow };

const live = {
  ...base,
  status: 'LIVE',
  pickStartedAt: serverNow,
  pickDeadlineAt: deadlineAt,
  pausedRemainingSeconds: null,
};
const paused = {
  ...base,
  status: 'PAUSED',
  pickStartedAt: null,
  pickDeadlineAt: null,
  pausedRemainingSeconds: 40,
};
const pick = {
  ...base,
  id: 'pick-1',
  overall: 1,
  round: 1,
  slot: 1,
  player: { id: 'player-1', name: 'Player One', position: 'MID', club: 'Carlton' },
  member: { id: 'member-1', displayName: 'One' },
  auto: false,
  madeAt: serverNow,
  timestamp: serverNow,
  currentPick: 2,
  status: 'LIVE',
  nextRound: 1,
  nextDirection: 'FORWARD',
  pickStartedAt: serverNow,
  pickDeadlineAt: deadlineAt,
  isComplete: false,
};

const afterStart = [
  ['draft:pick-made', pick],
  ['draft:auto-pick', { ...pick, auto: true }],
  [
    'draft:completed',
    { ...pick, status: 'COMPLETED', isComplete: true, pickStartedAt: null, pickDeadlineAt: null },
  ],
  ['draft:paused', paused],
  ['draft:resumed', live],
  ['draft:clock-repaired', live],
  ['draft:pick-undone', paused],
  [
    'draft:lobby-opened',
    { ...base, status: 'COUNTDOWN', lobbyOpenAt: serverNow, scheduledStartAt: deadlineAt },
  ],
] as const;

function record(event: string, payload: unknown): DraftOutboxEventRecord {
  return {
    id: 'event-1',
    draftId: 'draft-1',
    leagueId: 'league-1',
    event,
    payload,
    publishState: true,
    sequence: 5,
    clockRevision: 7,
    attempts: 0,
    lastError: null,
    lockedAt: null,
    lockedBy: null,
    publishedAt: null,
    createdAt: at,
  } as DraftOutboxEventRecord;
}

function board(status: string, revision = 7): CanonicalLiveDraftState {
  const clock = { status, revision, durationSeconds: 90, serverNow };
  return {
    leagueId: 'league-1',
    draftId: 'draft-1',
    throughSequence: 5,
    status,
    clock: {
      ...clock,
      ...(status === 'LIVE' ? { startedAt: serverNow, deadlineAt } : {}),
      ...(status === 'PAUSED' ? { remainingSeconds: 40 } : {}),
    },
    currentPick: {
      userId: 'user-1',
      memberId: 'member-1',
      pickNumber: 2,
      round: 1,
      slot: 1,
      expiresAt: at,
      startedAt: at,
    },
    picks: [
      {
        playerId: 'player-1',
        userId: 'user-1',
        memberId: 'member-1',
        pickNumber: 1,
        round: 1,
        slot: 1,
        auto: false,
        timestamp: at,
      },
    ],
    participants: [
      {
        userId: 'user-1',
        memberId: 'member-1',
        displayName: 'One',
        draftOrder: 1,
        isOnline: false,
        lastActivity: at,
      },
    ],
    timerSettings: { durationSeconds: 90 },
    draftSettings: { totalRounds: 1, totalTeams: 1, draftType: 'SNAKE', pickTimeLimit: 90 },
    paused: status === 'PAUSED',
    createdAt: at,
    updatedAt: at,
    lastActivity: at,
  } as CanonicalLiveDraftState;
}

/** What another Socket.IO instance reads from Redis. */
function throughPubSub(message: unknown) {
  return parseAndValidateEnvelope(
    JSON.stringify({ v: 2, message, instanceId: 'another-instance', publishedAt: 1 }),
    'draft-1'
  );
}

describe('buildDraftRealtimeV2Envelope', () => {
  it.each(afterStart)(
    'sends %s without the board, and other servers accept it',
    (event, payload) => {
      const envelope = buildDraftRealtimeV2Envelope(record(event, payload), board(payload.status));

      expect(envelope?.data).toEqual({ event: payload });
      expect(throughPubSub(envelope)).toMatchObject({ v: 2, message: envelope });
    }
  );

  it('sends the whole board when the draft starts, which clients read for kept players', () => {
    const envelope = buildDraftRealtimeV2Envelope(record('draft:started', live), board('LIVE'));

    expect(envelope?.data.state?.picks).toHaveLength(1);
    expect(envelope?.data.state?.participants).toHaveLength(1);
    expect(throughPubSub(envelope)).toMatchObject({ v: 2, message: envelope });
  });

  it('still checks the board it leaves out against the event', () => {
    const event = record('draft:pick-made', pick);

    expect(() => buildDraftRealtimeV2Envelope(event, board('LIVE', 8))).toThrow(
      'conflicting state revisions'
    );
    expect(() => buildDraftRealtimeV2Envelope(event, board('PAUSED'))).toThrow(
      'statuses must match'
    );
    expect(() =>
      buildDraftRealtimeV2Envelope(event, { ...board('LIVE'), throughSequence: 4 })
    ).toThrow('sequence boundary');
    expect(() =>
      buildDraftRealtimeV2Envelope(event, { ...board('LIVE'), leagueId: 'league-2' })
    ).toThrow('league IDs must match');
  });
});
