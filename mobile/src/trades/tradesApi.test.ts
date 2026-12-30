import { api } from '~/api/client';

import { fetchTrade } from './tradesApi';

jest.mock('expo-crypto', () => ({ randomUUID: () => 'key-1' }));
jest.mock('~/api/client', () => ({ ...jest.requireActual('~/api/client'), api: jest.fn() }));

const send = jest.mocked(api);
const answerWith = (...ids: string[]) =>
  send.mockResolvedValue({ trades: ids.map((id) => ({ id })), nextCursor: null });
const { signal } = new AbortController();

beforeEach(() => jest.clearAllMocks());

it('asks for one trade once', async () => {
  answerWith('t1');
  expect((await fetchTrade('l1', 't1', signal)).trade).toEqual({ id: 't1' });
  expect(send.mock.calls.map(([path]) => path)).toEqual(['/api/leagues/l1/trades?tradeId=t1']);
});

it('never shows another trade when an older server answers with a whole list', async () => {
  answerWith('t0', 't1');
  expect((await fetchTrade('l1', 't1', signal)).trade).toEqual({ id: 't1' });
  answerWith('t0');
  expect((await fetchTrade('l1', 't1', signal)).trade).toBeNull();
  expect(send).toHaveBeenCalledTimes(2);
});
