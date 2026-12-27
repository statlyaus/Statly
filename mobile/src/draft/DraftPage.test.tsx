import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, userEvent, waitFor } from '@testing-library/react-native';

import { api, ApiError } from '~/api/client';
import { queryClient } from '~/api/queryClient';
import { confirm } from '~/ui/confirm';

import DraftPage from './DraftPage';

jest.mock('~/lib/firebase', () => ({ auth: null }));
jest.mock('~/auth/AuthProvider', () => ({ useAuth: () => ({ user: { uid: 'u1' } }) }));
jest.mock('~/api/client', () => ({ ...jest.requireActual('~/api/client'), api: jest.fn() }));
jest.mock('~/ui/confirm', () => ({ confirm: jest.fn() }));
jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: jest.fn() }),
  useLocalSearchParams: () => ({ draftId: 'd1' }),
}));

const mockHandlers: Record<string, (event: unknown) => void> = {};
const mockSocket = {
  connected: true,
  on: (name: string, handler: (event: unknown) => void) => (mockHandlers[name] = handler),
  off: jest.fn(),
  emit: jest.fn(),
  timeout: () => ({
    emit: (_name: string, _request: unknown, answer: (late: unknown, reply: unknown) => void) =>
      setTimeout(() => answer(null, { ok: true }), 0),
  }),
};
jest.mock('~/lib/socket', () => ({
  useLiveSocket: () => ({ socket: mockSocket, status: 'connected' }),
}));

const player = (id: string, name: string) => ({
  id,
  name,
  position: 'MID',
  club: 'Carlton',
  gamesPlayed: 9,
  statlyZScore: 1,
  stats: {},
});
const saved = (overall: number, id: string, memberId: string) => ({
  id: `pick-${overall}`,
  overall,
  round: 1,
  slot: overall,
  auto: false,
  player: player(id, id),
  member: { id: memberId, displayName: memberId },
});

let picks: ReturnType<typeof saved>[];
let submitPick: () => unknown;
let bench: number;

function answer(path: string, options?: { method?: string }) {
  const now = new Date();
  if (options?.method === 'POST') return submitPick();
  if (path.includes('/picks')) {
    return {
      draftState: {
        currentPick: picks.length + 1,
        status: 'LIVE',
        eventSequence: picks.length + 1,
        clock: {
          status: 'LIVE',
          revision: picks.length + 1,
          durationSeconds: 60,
          serverNow: now.toISOString(),
          startedAt: now.toISOString(),
          deadlineAt: new Date(now.getTime() + 60_000).toISOString(),
        },
      },
      picks,
      pagination: { hasMore: false },
    };
  }
  if (path.includes('/players')) {
    return {
      players: [player('p1', 'Ann Able'), player('p2', 'Bo Best')],
      selectedCategories: [],
      categoryDirections: {},
      statSeason: 2025,
      pagination: { hasMore: false },
      draftReadiness: { playerPool: { availableCount: 2 } },
    };
  }
  if (path.endsWith('/pre-queue')) return { queue: [] };
  if (path.endsWith('/settings')) {
    return {
      roster: { positionLimits: { DEF: 1, MID: 1, RUC: 1, FWD: 1, BENCH: bench } },
      draft: { timeZone: 'Australia/Melbourne' },
    };
  }
  if (path.startsWith('/api/leagues/')) {
    return { draft: null, memberCount: 2, maxTeams: 2, league: { name: 'League' } };
  }
  return {
    id: 'd1',
    leagueId: 'l1',
    draftType: 'SNAKE',
    timePerPick: 60,
    status: 'LIVE',
    totalPicks: 10,
    participants: ['1', '2'].map((n) => ({
      slot: Number(n),
      member: { id: `m${n}`, userId: `u${n}`, displayName: `Team ${n}` },
    })),
    pickOwnerships: [],
    managerUserIds: [],
    draftReadiness: { blockers: [], playerPool: { availableCount: 2 } },
  };
}

const open = async () => {
  await render(
    <QueryClientProvider client={queryClient}>
      <DraftPage />
    </QueryClientProvider>
  );
  await screen.findByText('Your pick');
  await screen.findByText('Ann Able');
};
const draftFirst = async () =>
  userEvent.setup().press(screen.getAllByRole('button', { name: 'Draft' })[0]!);
const sent = () => jest.mocked(api).mock.calls.filter(([, options]) => options?.method === 'POST');

beforeEach(() => {
  picks = [];
  bench = 1;
  queryClient.clear();
  jest.mocked(api).mockReset();
  jest.mocked(api).mockImplementation(async (path, options) => answer(path, options) as never);
  jest.mocked(confirm).mockResolvedValue(true);
});
afterEach(() => queryClient.clear());

it('sends one confirmed pick for the turn on screen and shows it only once saved', async () => {
  submitPick = () => {
    picks = [saved(1, 'p1', 'm1')];
    return { pick: picks[0], currentPick: 2, isComplete: false };
  };
  await open();
  await draftFirst();
  expect(await screen.findByText('Team 2')).toBeTruthy();
  expect(sent()).toEqual([
    ['/api/drafts/d1/picks', { method: 'POST', body: { playerId: 'p1', expectedOverall: 1 } }],
  ]);
  expect(screen.queryByText('Ann Able')).toBeNull();
  expect(screen.queryAllByRole('button', { name: 'Draft' })).toHaveLength(0);
});

it('sends nothing when the coach does not confirm', async () => {
  jest.mocked(confirm).mockResolvedValue(false);
  await open();
  await draftFirst();
  expect(sent()).toHaveLength(0);
});

it('does not offer a player once your team has no spot for that position', async () => {
  bench = 0;
  picks = [saved(1, 'x1', 'm1'), saved(2, 'x2', 'm2'), saved(3, 'x3', 'm2'), saved(4, 'x4', 'm1')];
  await open();
  for (const button of screen.getAllByRole('button', { name: 'No spot' })) {
    expect(button).toBeDisabled();
  }
  expect(screen.queryAllByRole('button', { name: 'Draft' })).toHaveLength(0);
});

it('gives the server’s reason for a refusal and leaves the turn open', async () => {
  submitPick = () => {
    throw new ApiError('Player already picked', 400);
  };
  await open();
  await draftFirst();
  expect(await screen.findByText('Ann Able was not drafted. Player already picked.')).toBeTruthy();
  await waitFor(() => expect(screen.getAllByRole('button', { name: 'Draft' })[0]).toBeEnabled());
});

it('moves on with a live event and takes the player off the list', async () => {
  await open();
  await act(async () =>
    mockHandlers['draft:event:v2']!({
      draftId: 'd1',
      sequence: 2,
      event: 'draft:auto-pick',
      data: {
        event: {
          ...saved(1, 'p1', 'm1'),
          auto: true,
          currentPick: 2,
          status: 'LIVE',
          schedulingVersion: 2,
          durationSeconds: 60,
          serverNow: new Date().toISOString(),
          pickStartedAt: new Date().toISOString(),
          pickDeadlineAt: new Date(Date.now() + 60_000).toISOString(),
        },
      },
    })
  );
  expect(screen.getByText('Team 2')).toBeTruthy();
  expect(screen.getByText(/Statly made it when your clock ran out/)).toBeTruthy();
  expect(screen.queryByText('Ann Able')).toBeNull();
});

it('loads the players again when a pick was undone and made again while it was not looking', async () => {
  picks = [saved(1, 'gone', 'm1')];
  await render(
    <QueryClientProvider client={queryClient}>
      <DraftPage />
    </QueryClientProvider>
  );
  await screen.findByText('Ann Able');
  const pools = () =>
    jest.mocked(api).mock.calls.filter(([path]) => String(path).includes('player')).length;
  const before = pools();
  picks = [{ ...saved(1, 'other', 'm1'), id: 'made-again' }];
  await act(async () => {
    await queryClient.invalidateQueries({ queryKey: ['draft', 'd1', 'board'] });
  });
  await waitFor(() => expect(pools()).toBeGreaterThan(before));
});
