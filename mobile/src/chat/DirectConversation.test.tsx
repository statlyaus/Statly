import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, userEvent, waitFor } from '@testing-library/react-native';

import { api, ApiError } from '~/api/client';

import ConversationPage from './ConversationPage';

let mockParams: { conversationId: string; memberId?: string };
jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useIsFocused: () => true,
  useLocalSearchParams: () => mockParams,
  useRouter: () => ({ push: jest.fn(), dismissTo: jest.fn() }),
}));
jest.mock('expo-router/react-navigation', () => ({ useHeaderHeight: () => 0 }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
let mockUuid = 0;
jest.mock('expo-crypto', () => ({ randomUUID: () => `key-${(mockUuid += 1)}` }));
jest.mock('react-native-reanimated', () => ({ useReducedMotion: () => false }));
jest.mock('~/league/LeagueGate', () => ({
  LeagueGate: ({ children }: { children: (league: object) => React.ReactNode }) =>
    children({ leagueId: 'l1', timeZone: 'Australia/Melbourne' }),
}));
jest.mock('~/lib/socket', () => ({ useLiveSocket: () => ({ socket: null, status: 'failed' }) }));
jest.mock('~/api/client', () => ({ ...jest.requireActual('~/api/client'), api: jest.fn() }));

const BY_COACH = { conversationId: 'direct', memberId: 'rival' };
const BY_CONVERSATION = { conversationId: 'c9' };
const mine = (content: unknown) => ({
  id: `m-${content}`,
  author: { userId: 'u1', memberId: 'me', displayName: 'Me', teamName: 'Rockers' },
  content,
  mentions: [],
  context: null,
  gif: null,
  isOwn: true,
  createdAt: '2026-05-10T02:00:00Z',
  editedAt: null,
  moderationStatus: 'active',
});
const listed = {
  id: 'c9',
  kind: 'dm',
  otherCoach: { memberId: 'rival', teamName: 'Rival Rovers', displayName: 'Sam' },
  isFormerMember: false,
  lastMessage: null,
  unreadCount: 0,
};
const LOST = new ApiError('Statly could not be reached.', 0);
const user = userEvent.setup();

let client: QueryClient;
let saved: ReturnType<typeof mine>[];
/** Whether the two coaches have a conversation yet. */
let begun: boolean;
let conversations: () => unknown;
let post: (content: string) => Promise<unknown>;
let posted: { content: string; idempotencyKey: string }[];

beforeEach(() => {
  // The app's own stale time: a list loaded in the last 30 seconds is not asked for again by itself.
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity, staleTime: 30_000 } },
  });
  saved = [];
  begun = false;
  posted = [];
  conversations = () => ({ conversations: begun ? [listed] : [] });
  jest.mocked(api).mockImplementation(async (path, init) => {
    const { method = 'GET', body } = (init ?? {}) as {
      method?: string;
      body?: (typeof posted)[number];
    };
    if (path.endsWith('/direct/open')) return { conversationId: begun ? 'c9' : null };
    if (path.endsWith('/read')) return {};
    if (method === 'POST') {
      posted.push(body!);
      return post(body!.content);
    }
    if (path.endsWith('/conversations')) return conversations();
    if (path.includes('/messages')) return { items: saved, nextCursor: null };
    return {
      memberId: 'me',
      canPublish: true,
      canManage: false,
      standardsAccepted: true,
      mutedUntil: null,
      leagueConversationId: 'c1',
      mentionableMembers: [{ memberId: 'rival', teamName: 'Rival Rovers' }],
      unread: { chat: 0, board: 0, conversations: 0 },
    };
  });
});
afterEach(() => client.clear());

async function open(params: typeof mockParams) {
  mockParams = params;
  return render(
    <QueryClientProvider client={client}>
      <ConversationPage />
    </QueryClientProvider>
  );
}
const box = () => screen.findByLabelText('Message Rival Rovers');
async function write(content: string) {
  await user.type(await box(), content);
  await user.press(screen.getByRole('button', { name: 'Send' }));
}
function save(content: string) {
  begun = true;
  const message = mine(content);
  saved = [...saved, message];
  return { conversationId: 'c9', message };
}

it('keeps a second message that fails after the first has begun the conversation', async () => {
  let fail = () => {};
  let succeed = () => {};
  post = (content) =>
    new Promise((resolve, reject) => {
      if (content === 'A') succeed = () => resolve(save('A'));
      else fail = () => reject(LOST);
    });
  await open(BY_COACH);
  await write('A');
  await write('B');
  await act(async () => succeed());
  await waitFor(() =>
    expect(api).toHaveBeenCalledWith(
      expect.stringContaining('/conversations/c9/messages'),
      expect.anything()
    )
  );
  await act(async () => fail());

  expect(await screen.findByText('Not sent. Statly could not be reached.')).toBeOnTheScreen();
  expect(screen.getByText('B')).toBeOnTheScreen();
  post = async (content) => save(content).message;
  await user.press(screen.getByRole('button', { name: 'Send again' }));
  await waitFor(() => expect(screen.queryByText(/Not sent/)).toBeNull());
  expect(posted[2]!.idempotencyKey).toBe(posted[1]!.idempotencyKey);
});

it('shows a first message that failed when the chat is opened from the list later', async () => {
  post = async () => {
    throw LOST;
  };
  const page = await open(BY_COACH);
  await write('Trade?');
  await screen.findByText('Not sent. Statly could not be reached.');
  await page.unmount();

  // They write first.
  begun = true;
  await client.invalidateQueries({ refetchType: 'none' });
  await open(BY_CONVERSATION);
  expect(await screen.findByText('Not sent. Statly could not be reached.')).toBeOnTheScreen();
  expect(screen.getByText('Trade?')).toBeOnTheScreen();
});

it('brings back words typed before the conversation began, however slowly the chats load', async () => {
  const page = await open(BY_COACH);
  await user.type(await box(), 'About that ruck');
  await page.unmount();

  begun = true;
  // A list from before they wrote, then the new one.
  client.setQueryData(['chat', 'l1', 'conversations'], { conversations: [] }, { updatedAt: 1 });
  let load = () => {};
  conversations = () =>
    new Promise((resolve) => {
      load = () => resolve({ conversations: [listed] });
    });
  await open(BY_CONVERSATION);
  await screen.findByText('No messages yet');
  await act(async () => load());
  expect((await box()).props.value).toBe('About that ruck');
  await user.clear(await box());
});

it('can still write in a conversation that is not in the list', async () => {
  begun = true;
  conversations = () => ({ conversations: [] });
  await open(BY_CONVERSATION);
  expect(await screen.findByLabelText('Message this coach')).toBeOnTheScreen();
});

const NO_LIST =
  'Your chats did not load, so you cannot write here yet. This page keeps trying to load them.';
const LIST_KEY = ['chat', 'l1', 'conversations'];
/** The list as it was before the other coach wrote. */
const cacheListWithout = (updatedAt = Date.now()) =>
  client.setQueryData(LIST_KEY, { conversations: [] }, { updatedAt });
const reloadList = () => act(() => client.invalidateQueries({ queryKey: LIST_KEY }));
const NOT_SENT = 'Not sent. Statly could not be reached.';

it('offers no message box from an old list whose reload failed, then keeps what fails to send', async () => {
  begun = true;
  cacheListWithout(1);
  conversations = () => {
    throw LOST;
  };
  post = async () => {
    throw LOST;
  };
  await open(BY_CONVERSATION);
  expect(await screen.findByText(NO_LIST)).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();

  conversations = () => ({ conversations: [listed] });
  await reloadList();
  await write('X');
  expect(await screen.findByText(NOT_SENT)).toBeOnTheScreen();
  expect(screen.queryByText(NO_LIST)).toBeNull();
  await reloadList();
  expect(screen.getByText(NOT_SENT)).toBeOnTheScreen();
});

it('keeps a failed message on screen when the chat leaves the list', async () => {
  begun = true;
  post = async () => {
    throw LOST;
  };
  await open(BY_CONVERSATION);
  await write('X');
  await screen.findByText(NOT_SENT);

  conversations = () => ({ conversations: [] });
  await reloadList();
  expect(await screen.findByLabelText('Message this coach')).toBeOnTheScreen();
  expect(screen.getByText(NOT_SENT)).toBeOnTheScreen();
  expect(screen.getByText('X')).toBeOnTheScreen();
});

it('brings back typed words when the coach wrote since the list last loaded', async () => {
  const page = await open(BY_COACH);
  await user.type(await box(), 'About that ruck');
  await page.unmount();

  begun = true;
  cacheListWithout();
  await open(BY_CONVERSATION);
  expect((await box()).props.value).toBe('About that ruck');
  await user.clear(await box());
});

it('keeps a message that fails after the list reloads with the chat in it', async () => {
  begun = true;
  cacheListWithout();
  let fail = () => {};
  post = () => new Promise((_resolve, reject) => (fail = () => reject(LOST)));
  await open(BY_CONVERSATION);
  await write('X');
  await reloadList();
  await act(async () => fail());
  expect(await screen.findByText(NOT_SENT)).toBeOnTheScreen();
  expect(screen.getByText('X')).toBeOnTheScreen();
});

it('keeps a message sent in a hidden chat when sending brings the chat back to the list', async () => {
  begun = true;
  conversations = () => ({ conversations: [] });
  post = async () => {
    throw LOST;
  };
  await open(BY_CONVERSATION);
  await user.type(await screen.findByLabelText('Message this coach'), 'X');
  await user.press(screen.getByRole('button', { name: 'Send' }));
  await screen.findByText(NOT_SENT);

  conversations = () => ({ conversations: [listed] });
  await reloadList();
  expect(await box()).toBeOnTheScreen();
  expect(screen.getByText(NOT_SENT)).toBeOnTheScreen();
});

it('starts afresh when the same page is given another chat', async () => {
  begun = true;
  const other = {
    ...listed,
    id: 'c8',
    otherCoach: { memberId: 'ann', teamName: 'Ann Arrows', displayName: 'Ann' },
  };
  conversations = () => ({ conversations: [listed, other] });
  post = async () => {
    throw LOST;
  };
  const page = await open(BY_CONVERSATION);
  await write('X');
  await screen.findByText(NOT_SENT);
  await user.type(await box(), 'Half a thought');

  mockParams = { conversationId: 'c8' };
  await page.rerender(
    <QueryClientProvider client={client}>
      <ConversationPage />
    </QueryClientProvider>
  );
  expect((await screen.findByLabelText('Message Ann Arrows')).props.value).toBe('');
  expect(screen.queryByText(NOT_SENT)).toBeNull();

  mockParams = BY_CONVERSATION;
  await page.rerender(
    <QueryClientProvider client={client}>
      <ConversationPage />
    </QueryClientProvider>
  );
  expect((await box()).props.value).toBe('Half a thought');
  expect(screen.getByText(NOT_SENT)).toBeOnTheScreen();
  await user.clear(await box());
});

it('goes on saying why there is no message box while the chats fail, and recovers by itself', async () => {
  jest.useFakeTimers();
  try {
    begun = true;
    conversations = () => {
      throw LOST;
    };
    await open(BY_CONVERSATION);
    await act(() => jest.advanceTimersByTimeAsync(0));
    expect(screen.getByText(NO_LIST)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();

    // Still said while the next try is out.
    let settle = () => {};
    conversations = () =>
      new Promise((resolve) => {
        settle = () => resolve({ conversations: [listed] });
      });
    await act(() => jest.advanceTimersByTimeAsync(35_000));
    expect(screen.getByText(NO_LIST)).toBeOnTheScreen();

    await act(async () => settle());
    await act(() => jest.advanceTimersByTimeAsync(0));
    expect(screen.getByLabelText('Message Rival Rovers')).toBeOnTheScreen();
    expect(screen.queryByText(NO_LIST)).toBeNull();
  } finally {
    jest.useRealTimers();
  }
});
