import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const fetchApi = vi.hoisted(() => vi.fn());
// Each row draws its club jumper once, so the clubs drawn are the rows that rendered.
const drawnClubs = vi.hoisted(() => [] as string[]);

vi.mock('@/contexts/SocketContext', () => ({
  useSocket: () => null,
  useSocketReconnectExhausted: () => false,
}));
vi.mock('@/lib/api', () => ({ fetchApi }));
vi.mock('@/components/ui/SketchClub', () => ({
  SketchClub: ({ club }: { club: string }) => {
    drawnClubs.push(club);
    return null;
  },
}));
vi.mock('@/components/league/social/LeagueSocialWidgetProvider', () => {
  const widget = { open: vi.fn(), setLeagueContext: vi.fn() };
  return { useLeagueSocialWidget: () => widget };
});
vi.mock('@/components/draft/LivePickHeader', () => ({ default: () => null }));
vi.mock('@/components/draft/PickFeed', () => ({ default: () => null }));
vi.mock('@/components/draft/DraftLeftRail', () => ({ default: () => null }));
vi.mock('@/components/draft/ConnectionStatus', () => ({ default: () => null }));
vi.mock('@/components/draft/DraftControls', () => ({ default: () => null }));

import UnifiedDraftRoom from '@/components/draft/UnifiedDraftRoom';
import { DraftProvider, useDraft } from '@/contexts/DraftContext';

const pool = ['Ash', 'Bo', 'Cam'].map((name, index) => ({
  id: `player-${index}`,
  name,
  position: 'MID',
  club: `Club ${name}`,
  isAvailable: true,
  statlyZScore: 3 - index,
}));

let clockRevision: number | undefined;
function ClockProbe() {
  clockRevision = useDraft().liveState.clock?.revision;
  return null;
}

async function openRoom() {
  render(
    <DraftProvider
      draftId="draft-1"
      userId="user-1"
      initialSnapshot={
        {
          draft: {
            id: 'draft-1',
            name: 'Live Draft',
            leagueId: 'league-1',
            status: 'LIVE',
            currentPick: 1,
            totalPicks: 20,
            round: 1,
            direction: 'FORWARD',
          },
          participants: [
            { id: 'member-2', userId: 'user-2', displayName: 'Opponent', slot: 1, queue: [] },
            { id: 'member-1', userId: 'user-1', displayName: 'Tester', slot: 2, queue: [] },
          ],
          availablePlayers: pool,
          picks: [],
          ts: 1,
        } as any
      }
    >
      <ClockProbe />
      <UnifiedDraftRoom draftId="draft-1" userId="user-1" />
    </DraftProvider>
  );
  await act(() => vi.advanceTimersByTimeAsync(100));
  expect(screen.getByRole('button', { name: 'Watch Bo' })).toBeInTheDocument();
}

describe('UnifiedDraftRoom row renders', () => {
  beforeAll(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  beforeEach(() => {
    vi.useFakeTimers();
    fetchApi.mockImplementation(async (endpoint: string, init?: { method?: string }) => {
      if (init?.method) return { data: { watchlistItem: { playerId: 'player-1', priority: 1 } } };
      if (endpoint.startsWith('drafts/draft-1/players')) {
        return { data: { players: pool, pagination: { hasMore: false } } };
      }
      if (endpoint.startsWith('drafts/draft-1/picks')) {
        const serverNow = new Date().toISOString();
        return {
          data: {
            picks: [],
            draftState: {
              currentPick: 1,
              status: 'LIVE',
              clock: {
                status: 'LIVE',
                revision: 9,
                durationSeconds: 120,
                serverNow,
                startedAt: serverNow,
                deadlineAt: new Date(Date.now() + 120_000).toISOString(),
              },
            },
          },
        };
      }
      return { data: {} };
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('draws no player row again when the regular read-back only moves the clock', async () => {
    await openRoom();
    expect(clockRevision).toBeUndefined();
    drawnClubs.length = 0;

    await act(() => vi.advanceTimersByTimeAsync(5_000));

    expect(clockRevision).toBe(9);
    expect(drawnClubs).toEqual([]);
  });

  it('draws only the watched player again when a player is watched', async () => {
    await openRoom();
    drawnClubs.length = 0;

    fireEvent.click(screen.getByRole('button', { name: 'Watch Bo' }));
    await act(() => vi.advanceTimersByTimeAsync(100));

    expect(screen.getByRole('button', { name: 'Watch Bo' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(new Set(drawnClubs)).toEqual(new Set(['Club Bo']));
  });
});
