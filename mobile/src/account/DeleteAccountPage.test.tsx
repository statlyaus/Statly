import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, userEvent, waitFor } from '@testing-library/react-native';

import { api, ApiError } from '~/api/client';
import { requestAppleSignIn } from '~/auth/providers';
import { reportError } from '~/lib/crashReports';

import DeleteAccountPage from './DeleteAccountPage';

const mockLeave = jest.fn(async () => undefined);
let mockProviders = ['password'];
jest.mock('~/api/client', () => ({ ...jest.requireActual('~/api/client'), api: jest.fn() }));
jest.mock('~/config', () => ({
  ...jest.requireActual('~/config'),
  firebaseConfig: { apiKey: 'k' },
}));
jest.mock('~/lib/crashReports', () => ({ reportError: jest.fn() }));
jest.mock('~/auth/providers', () => ({ requestAppleSignIn: jest.fn() }));
jest.mock('~/auth/AuthProvider', () => ({
  useAuth: () => ({
    leaveDeletedAccount: mockLeave,
    user: {
      uid: 'me',
      getIdToken: async () => 'id-token',
      providerData: mockProviders.map((providerId) => ({ providerId })),
    },
  }),
}));

const send = jest.mocked(api);
const apple = jest.mocked(requestAppleSignIn);
const revoke = jest.fn();
const order: string[] = [];

beforeEach(() => {
  jest.clearAllMocks();
  order.length = 0;
  mockProviders = ['password'];
  global.fetch = revoke;
  revoke.mockImplementation(async () => {
    order.push('revoke');
    return { ok: true, status: 200 };
  });
  send.mockImplementation(async () => {
    order.push('delete');
    return { ok: true };
  });
  apple.mockResolvedValue({ authorizationCode: 'code' } as never);
});

async function confirmDelete() {
  await render(
    <QueryClientProvider client={new QueryClient()}>
      <DeleteAccountPage />
    </QueryClientProvider>
  );
  const user = userEvent.setup();
  const button = screen.getByRole('button', { name: 'Delete account' });
  expect(button).toBeDisabled();
  await user.type(screen.getByLabelText('Type DELETE to confirm'), 'DELETE');
  await user.press(button);
  return user;
}

it('deletes after the typed word, then leaves', async () => {
  await confirmDelete();
  await waitFor(() => expect(mockLeave).toHaveBeenCalled());
  expect(send).toHaveBeenCalledWith('/api/account', { method: 'DELETE' });
  expect(apple).not.toHaveBeenCalled();
});

it('stays signed in and shows the server’s words when it refuses', async () => {
  const words =
    'Your draft in Pub league is under way. You can delete your account once it finishes.';
  send.mockRejectedValue(new ApiError(words, 409, 'draft-running'));
  await confirmDelete();
  expect(await screen.findByText(words)).toBeOnTheScreen();
  expect(mockLeave).not.toHaveBeenCalled();
});

it('ends Apple’s grant before deleting', async () => {
  mockProviders = ['apple.com'];
  await confirmDelete();
  await waitFor(() => expect(mockLeave).toHaveBeenCalled());
  expect(order).toEqual(['revoke', 'delete']);
  expect(revoke.mock.calls[0][0]).toBe(
    'https://identitytoolkit.googleapis.com/v2/accounts:revokeToken?key=k'
  );
  expect(JSON.parse(revoke.mock.calls[0][1].body)).toEqual({
    providerId: 'apple.com',
    tokenType: '3',
    token: 'code',
    idToken: 'id-token',
  });
});

it('reports a grant that would not end and still deletes', async () => {
  mockProviders = ['apple.com'];
  revoke.mockResolvedValue({ ok: false, status: 400 });
  await confirmDelete();
  await waitFor(() => expect(mockLeave).toHaveBeenCalled());
  expect(reportError).toHaveBeenCalled();
});

it('deletes nothing when Apple’s sheet is closed, and offers to go on without it', async () => {
  mockProviders = ['apple.com'];
  apple.mockRejectedValue(Object.assign(new Error(), { code: 'ERR_REQUEST_CANCELED' }));
  const user = await confirmDelete();
  await screen.findByText(/Your account is not deleted/);
  expect(send).not.toHaveBeenCalled();
  await user.press(screen.getByRole('button', { name: 'Delete without Apple' }));
  await waitFor(() => expect(mockLeave).toHaveBeenCalled());
});
