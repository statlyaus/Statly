import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, userEvent } from '@testing-library/react-native';

import { api, ApiError } from '~/api/client';
import type { WaiversSnapshot } from '~/waivers/waiversTypes';

import ClaimPage from './ClaimPage';
import type { LeaguePlayerDetail } from './playersTypes';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ back: jest.fn() }),
  useLocalSearchParams: () => ({ playerId: 'target' }),
}));
jest.mock('~/api/client', () => ({ ...jest.requireActual('~/api/client'), api: jest.fn() }));
jest.mock('~/league/LeagueGate', () => ({
  LeagueGate: ({ children }: { children: (league: object) => React.ReactNode }) =>
    children({ leagueId: 'l1', timeZone: 'Australia/Melbourne' }),
}));

const send = jest.mocked(api);
const user = userEvent.setup();
let refusal: Error | null;
/** What the server saved before `refusal` reached the app. */
let saved: LeaguePlayerDetail['status'] | null;

async function open(
  status: LeaguePlayerDetail['status'],
  yourRoster: LeaguePlayerDetail['yourRoster']
) {
  const player: LeaguePlayerDetail = {
    id: 'target',
    name: 'Tom Target',
    club: 'Carlton',
    position: 'MID',
    columns: [],
    seasons: [],
    status,
    yourRoster,
  };
  const waivers: WaiversSnapshot = {
    claims: [
      {
        id: 'c1',
        playerId: 'other',
        priority: 1,
        status: 'PENDING',
        createdAt: '2026-06-01T00:00:00.000Z',
        bidAmount: 60,
      },
    ],
    roster: { id: 'me', playerIds: ['ann'] },
    activity: [],
    remainingFAAB: 100,
    initialSettings: { waiverSettings: { system: 'FAAB' } },
    playersIndex: { ann: { id: 'ann', name: 'Ann Able' } },
  };
  send.mockImplementation(async (path, options) => {
    if (options?.method !== 'POST') return path.includes('/waivers') ? waivers : { ...player };
    if (saved) player.status = saved;
    if (refusal) throw refusal;
    return path.endsWith('/submit')
      ? { id: 'c2', playerId: 'target', settlesAt: '2026-06-16T20:00:00.000Z' }
      : { playerId: 'target', dropped: null };
  });
  await render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { gcTime: 0 } },
        })
      }
    >
      <ClaimPage />
    </QueryClientProvider>
  );
  await screen.findByText('Tom Target');
}

const sent = () => send.mock.calls.filter(([, options]) => options?.method === 'POST');
const press = (name: string | RegExp) => user.press(screen.getByRole('button', { name }));

beforeEach(() => {
  jest.clearAllMocks();
  refusal = null;
  saved = null;
});

it('will not add to a full team until someone is chosen to drop', async () => {
  await open({ kind: 'free_agent' }, { count: 4, capacity: 4 });
  await press('Add player');
  expect(screen.getByText('Choose a player to drop first.')).toBeOnTheScreen();
  expect(sent()).toHaveLength(0);

  await press(/Ann Able/);
  await press('Add and drop Ann Able');
  expect(await screen.findByText('Tom Target is on your team')).toBeOnTheScreen();
  expect(sent()[0]).toEqual([
    '/api/leagues/l1/roster/add',
    { method: 'POST', body: { playerId: 'target', dropPlayerId: 'ann' } },
  ]);
});

it('holds a bid to what other claims leave, then says when the claim is decided', async () => {
  await open({ kind: 'waivers', decidedAt: '2026-06-16T20:00:00.000Z' }, { count: 3, capacity: 4 });
  const bid = screen.getByLabelText('Your bid');
  await user.type(bid, '41');
  await press('Send claim');
  expect(screen.getByText('You can bid up to $40. Your other claims hold $60.')).toBeOnTheScreen();
  expect(sent()).toHaveLength(0);

  await user.clear(bid);
  await user.type(bid, '40');
  await press('Send claim');
  expect(await screen.findByText('Claim sent for Tom Target')).toBeOnTheScreen();
  expect(screen.getByText(/^It is decided Wed,? 17 June?/)).toBeOnTheScreen();
  expect(sent()[0]?.[1]?.body).toEqual({
    teamId: 'me',
    playerId: 'target',
    priority: 2,
    bidAmount: 40,
  });
});

it('asks for a drop when the server says the team is full after all', async () => {
  await open({ kind: 'free_agent' }, { count: 3, capacity: 4 });
  refusal = new ApiError('Your roster is full.', 422, 'ROSTER_FULL');
  await press('Add player');

  expect(await screen.findByText('Choose who to drop')).toBeOnTheScreen();
  expect(screen.getByText('Tom Target was not added. Your roster is full.')).toBeOnTheScreen();
  expect(screen.queryByText('Tom Target is on your team')).toBeNull();
});

const LOST = new ApiError('Statly could not be reached. Check your connection and try again.', 0);

it('shows the player on your team when only the answer was lost', async () => {
  await open({ kind: 'free_agent' }, { count: 3, capacity: 4 });
  refusal = LOST;
  saved = { kind: 'yours' };
  await press('Add player');

  expect(await screen.findByText('Tom Target is on your team')).toBeOnTheScreen();
  expect(screen.queryByText(/was not added|is taken/)).toBeNull();
});

it.each([
  [
    { kind: 'free_agent' } as const,
    'Add player',
    'No answer came back, so Tom Target may or may not have been added. Check your team before you try again.',
  ],
  [
    { kind: 'waivers', decidedAt: '2026-06-16T20:00:00.000Z' } as const,
    'Send claim',
    'No answer came back, so your claim may or may not have been sent. Check your waivers page before you try again.',
  ],
])('does not call a lost answer a failure: %j', async (status, button, words) => {
  await open(status, { count: 3, capacity: 4 });
  if (status.kind === 'waivers') await user.type(screen.getByLabelText('Your bid'), '10');
  const reads = send.mock.calls.length;
  refusal = LOST;
  await press(button);

  expect(await screen.findByText(words)).toBeOnTheScreen();
  // The send, then both of the form's reads again.
  expect(send.mock.calls.length).toBe(reads + 3);
});
