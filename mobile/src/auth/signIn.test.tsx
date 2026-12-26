import { act, render, screen, userEvent, waitFor } from '@testing-library/react-native';
import {
  getMultiFactorResolver,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  TotpMultiFactorGenerator,
  type User,
} from 'firebase/auth';
import { useEffect } from 'react';

import { setSessionEndedHandler } from '~/api/client';

import { AuthProvider, onBeforeSignOut, useAuth } from './AuthProvider';
import CodePage from './CodePage';
import ResetPasswordPage from './ResetPasswordPage';
import SignInPage from './SignInPage';

const mockPush = jest.fn();
let mockParams: Record<string, string> = {};
let mockAuth: object | null = {};
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  useLocalSearchParams: () => mockParams,
  Redirect: ({ href }: { href: string }) =>
    jest.requireActual('react').createElement('Goes', { testID: href }),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0 }) }));
jest.mock('./providers', () => ({
  googleAvailable: false,
  forgetGoogleAccount: jest.fn(async () => undefined),
}));
jest.mock('~/api/client', () => ({ setSessionEndedHandler: jest.fn() }));
jest.mock('~/api/queryClient', () => ({ queryClient: { clear: jest.fn() } }));
jest.mock('~/lib/socket', () => ({ closeSocket: jest.fn() }));
jest.mock('~/lib/firebase', () => ({
  get auth() {
    return mockAuth;
  },
}));
jest.mock('firebase/auth', () => ({
  getMultiFactorResolver: jest.fn(),
  onAuthStateChanged: jest.fn(),
  sendPasswordResetEmail: jest.fn(async () => {
    throw Object.assign(new Error(), { code: 'auth/user-not-found' });
  }),
  signInWithEmailAndPassword: jest.fn(),
  signOut: jest.fn(async () => undefined),
  TotpMultiFactorGenerator: { FACTOR_ID: 'totp', assertionForSignIn: jest.fn(() => 'assertion') },
}));

let setUser: (user: User | null) => void = () => undefined;
let context: ReturnType<typeof useAuth>;
const signIn = jest.mocked(signInWithEmailAndPassword);
const failed = (code: string) => Object.assign(new Error(), { code });

function Probe() {
  const value = useAuth();
  useEffect(() => {
    context = value;
  });
  return null;
}
const inApp = (page: React.ReactElement) => (
  <AuthProvider>
    <Probe />
    {page}
  </AuthProvider>
);

beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
  mockAuth = {};
  jest.mocked(onAuthStateChanged).mockImplementation((_auth, next) => {
    setUser = next as typeof setUser;
    setUser(null);
    return () => undefined;
  });
});

async function submit() {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Email'), 'a@b.co');
  await user.type(screen.getByLabelText('Password'), 'password1');
  await user.press(screen.getByRole('button', { name: 'Sign in' }));
}

it('says so when the build has no sign-in settings', async () => {
  mockAuth = null;
  await render(inApp(<SignInPage />));
  expect(screen.getByText('Sign-in is not set up')).toBeOnTheScreen();
  expect(screen.queryByRole('button', { name: 'Sign in' })).not.toBeOnTheScreen();
});

it('says a wrong password plainly', async () => {
  signIn.mockRejectedValue(failed('auth/invalid-credential'));
  await render(inApp(<SignInPage />));
  await submit();
  expect(await screen.findByText('That email and password do not match.')).toBeOnTheScreen();
});

it('takes a two-step coach through the code, and a wrong code does not start again', async () => {
  const resolveSignIn = jest.fn().mockRejectedValueOnce(failed('auth/invalid-verification-code'));
  signIn.mockRejectedValue(failed('auth/multi-factor-auth-required'));
  jest
    .mocked(getMultiFactorResolver)
    .mockReturnValue({ hints: [{ factorId: 'totp', uid: 'f1' }], resolveSignIn } as never);
  const view = await render(inApp(<SignInPage />));
  await submit();
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/code'));

  await view.rerender(inApp(<CodePage />));
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('6-digit code'), '111111');
  expect(await screen.findByText(/did not match/)).toBeOnTheScreen();
  resolveSignIn.mockResolvedValue({});
  await user.type(screen.getByLabelText('6-digit code'), '222222');
  await waitFor(() => expect(resolveSignIn).toHaveBeenCalledTimes(2));
  expect(TotpMultiFactorGenerator.assertionForSignIn).toHaveBeenLastCalledWith('f1', '222222');
});

it('sends the code page back to sign-in when nothing is waiting for a code', async () => {
  await render(inApp(<CodePage />));
  expect(screen.getByTestId('/sign-in')).toBeOnTheScreen();
});

it('tells a Facebook coach how to get in, without saying whether the address has an account', async () => {
  mockParams = { from: 'facebook', email: 'a@b.co' };
  await render(inApp(<ResetPasswordPage />));
  expect(screen.getByText(/no Facebook sign-in/)).toBeOnTheScreen();
  await userEvent.setup().press(screen.getByRole('button', { name: 'Email me a link' }));
  expect(await screen.findByText(/If that address has an account/)).toBeOnTheScreen();
});

it('finishes sign-out clean-up while the credential still works', async () => {
  const order: string[] = [];
  jest.mocked(signOut).mockImplementation(async () => void order.push('signed out'));
  const remove = onBeforeSignOut(async () => void order.push('cleaned up'));
  await render(inApp(<></>));
  await act(() => context.signOut());
  remove();
  expect(order).toEqual(['cleaned up', 'signed out']);
});

it('says the account is deleted, not that the sign-in was refused', async () => {
  await render(inApp(<SignInPage />));
  await act(async () => setUser({ uid: 'me' } as User));
  await act(() => context.leaveDeletedAccount());
  const refused = jest.mocked(setSessionEndedHandler).mock.calls[0][0];
  await act(async () => refused());
  await act(async () => setUser(null));
  expect(screen.getByText('Your Statly account is deleted.')).toBeOnTheScreen();
});
