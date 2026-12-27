import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, userEvent, waitFor } from '@testing-library/react-native';
import { ActionSheetIOS } from 'react-native';

import { api, ApiError } from '~/api/client';
import { confirm } from '~/ui/confirm';

import ConversationPage from './ConversationPage';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useIsFocused: () => true,
  useLocalSearchParams: () => ({ conversationId: 'league' }),
  useRouter: () => ({ push: mockPush }),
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
jest.mock('~/ui/confirm', () => ({ confirm: jest.fn() }));
jest.mock('~/ui/Button', () => ({
  ...jest.requireActual('~/ui/Button'),
  confirmHaptic: jest.fn(),
}));
jest.mock('~/api/client', () => ({
  ...jest.requireActual('~/api/client'),
  api: jest.fn(),
}));

const theirs = {
  id: 'm1',
  author: { userId: 'u2', memberId: 'rival', displayName: 'Sam', teamName: 'Rival Rovers' },
  content: 'You have no chance',
  mentions: [],
  context: null,
  gif: null,
  isOwn: false,
  createdAt: '2026-05-10T02:00:00Z',
  editedAt: null,
  moderationStatus: 'active',
};
const summary = {
  memberId: 'me',
  canPublish: true,
  canManage: false,
  standardsAccepted: true,
  mutedUntil: null,
  leagueConversationId: 'c1',
  mentionableMembers: [{ memberId: 'rival', teamName: 'Rival Rovers' }],
  unread: { chat: 0, board: 0, conversations: 0 },
};

type Request = { method?: string; body?: Record<string, unknown> };
const posts = (path: string) =>
  jest
    .mocked(api)
    .mock.calls.filter(([url, init]) => url.includes(path) && (init as Request)?.method === 'POST')
    .map(([, init]) => (init as Request).body);

let answers: Record<string, (body?: Record<string, unknown>) => unknown>;
let client: QueryClient;

beforeEach(async () => {
  jest.clearAllMocks();
  let messages = [theirs];
  answers = {
    'GET /summary': () => summary,
    'GET /conversations': () => ({ conversations: [] }),
    'GET /messages': () => ({ items: messages, nextCursor: null }),
    'POST /blocks': () => {
      messages = [];
      return { id: 'b1' };
    },
  };
  jest.mocked(api).mockImplementation(async (path, init) => {
    const { method = 'GET', body } = (init ?? {}) as Request;
    const place = Object.keys(answers).find((key) => {
      const [verb, end] = key.split(' ');
      return verb === method && path.split('?')[0].endsWith(end);
    });
    return (place ? answers[place](body) : {}) as never;
  });
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  await render(
    <QueryClientProvider client={client}>
      <ConversationPage />
    </QueryClientProvider>
  );
  await screen.findByText('You have no chance');
});

afterEach(() => client.clear());

it('keeps a message that did not send, and sends the same one again', async () => {
  const user = userEvent.setup();
  answers['POST /messages'] = () => {
    throw new ApiError('Statly could not be reached.', 0);
  };
  await user.type(screen.getByLabelText('Message league chat'), 'Watch us @Rival Rovers');
  await user.press(screen.getByRole('button', { name: 'Send' }));
  expect(await screen.findByText('Not sent. Statly could not be reached.')).toBeOnTheScreen();
  expect(screen.getByText('Watch us @Rival Rovers')).toBeOnTheScreen();

  answers['POST /messages'] = (body) => ({
    ...theirs,
    id: 'm2',
    isOwn: true,
    content: body?.content,
    mentions: summary.mentionableMembers,
  });
  await user.press(screen.getByRole('button', { name: 'Send again' }));
  await waitFor(() => expect(screen.queryByText(/Not sent/)).not.toBeOnTheScreen());

  const [first, second] = posts('/messages');
  expect(second).toEqual(first);
  expect(first?.idempotencyKey).toMatch(/^key-/);
});

async function chooseFromMore(title: string) {
  const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockReturnValue();
  await userEvent
    .setup()
    .press(screen.getByRole('button', { name: 'More for the message from Rival Rovers' }));
  const [{ options }, choose] = sheet.mock.lastCall!;
  expect(options).toContain(title);
  await act(async () => choose(options.indexOf(title)));
}

it('offers report and block on what someone else wrote, and clears it once they are blocked', async () => {
  jest.mocked(confirm).mockResolvedValue(true);
  await chooseFromMore('Report message');
  expect(mockPush).toHaveBeenCalledWith({
    pathname: '/chat/report',
    params: {
      contentType: 'message',
      contentId: 'm1',
      teamName: 'Rival Rovers',
      memberId: 'rival',
    },
  });

  await chooseFromMore('Block this coach');
  await waitFor(() => expect(screen.queryByText('You have no chance')).not.toBeOnTheScreen());
  expect(posts('/blocks')).toEqual([{ memberId: 'rival' }]);
});

it('leaves what they wrote in place when the block is refused', async () => {
  jest.mocked(confirm).mockResolvedValue(true);
  answers['POST /blocks'] = () => {
    throw new ApiError('That coach was not blocked. Try again.', 500);
  };
  await chooseFromMore('Block this coach');
  expect(await screen.findByText('That coach was not blocked. Try again.')).toBeOnTheScreen();
  expect(screen.getByText('You have no chance')).toBeOnTheScreen();
});
