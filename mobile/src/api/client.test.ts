import { api, ApiError, setSessionEndedHandler, toApiError } from './client';

const mockGetIdToken = jest.fn(async (fresh?: boolean) => (fresh ? 'fresh' : 'stale'));
jest.mock('~/lib/firebase', () => ({
  auth: { currentUser: { getIdToken: (fresh?: boolean) => mockGetIdToken(fresh) } },
}));

const answer = (status: number, body: unknown) =>
  ({ ok: status < 400, status, json: async () => body }) as Response;
const sentTokens = () =>
  jest
    .mocked(fetch)
    .mock.calls.map(([, init]) => (init?.headers as Record<string, string>).Authorization);

beforeEach(() => {
  global.fetch = jest.fn();
});

it('sends a refused request once more with a fresh token', async () => {
  jest
    .mocked(fetch)
    .mockResolvedValueOnce(answer(401, { error: 'Unauthorized' }))
    .mockResolvedValueOnce(answer(200, { success: true, data: { ok: 1 } }));
  await expect(api('/api/x')).resolves.toEqual({ ok: 1 });
  expect(sentTokens()).toEqual(['Bearer stale', 'Bearer fresh']);
});

it('ends the session when the fresh token is refused too', async () => {
  const ended = jest.fn();
  setSessionEndedHandler(ended);
  jest.mocked(fetch).mockResolvedValue(answer(401, { error: 'Unauthorized' }));
  await expect(api('/api/x')).rejects.toMatchObject({ status: 401 });
  expect(ended).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledTimes(2);
});

it('says the server could not be reached when no answer comes', async () => {
  jest.mocked(fetch).mockRejectedValue(new TypeError('Network request failed'));
  const error: unknown = await api('/api/x').catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(ApiError);
  expect((error as ApiError).offline).toBe(true);
});

it('treats a 200 that says it failed as a failure', async () => {
  jest.mocked(fetch).mockResolvedValue(answer(200, { success: false, error: 'League is full.' }));
  await expect(api('/api/x')).rejects.toThrow('League is full.');
});

it.each([
  [400, { error: 'Team name is taken.' }, 'Team name is taken.'],
  [400, { error: { message: 'Nested words.', code: 'x' } }, 'Nested words.'],
  [409, { error: 'Refused', details: ['Archie Abbott is locked.'] }, 'Archie Abbott is locked.'],
  [403, { error: 'Forbidden' }, 'You do not have access to this.'],
  [500, null, 'Something went wrong at our end. Try again shortly.'],
])('puts a %i in words a coach can use', (status, body, words) => {
  expect(toApiError(status, body).message).toBe(words);
});

it('signs out only when the sign-in is over, not when it could not be checked', async () => {
  const ended = jest.fn();
  setSessionEndedHandler(ended);
  mockGetIdToken.mockRejectedValueOnce({ code: 'auth/too-many-requests' });
  await expect(api('/api/x')).rejects.toMatchObject({ status: 0 });
  expect(ended).not.toHaveBeenCalled();

  mockGetIdToken.mockRejectedValueOnce({ code: 'auth/user-token-expired' });
  await expect(api('/api/x')).rejects.toMatchObject({ status: 401 });
  expect(ended).toHaveBeenCalledTimes(1);
});
