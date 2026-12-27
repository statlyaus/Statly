import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import AuthForm from '@/components/auth/AuthForm';
import { useAuth } from '@/contexts/AuthContext';
import {
  consumePendingMigrationImportHash,
  encodeMigrationImportHash,
} from '@/lib/leagues/migrationImportHash';

const mocks = vi.hoisted(() => ({ replace: vi.fn(), showNotification: vi.fn() }));

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: mocks.replace }),
}));
vi.mock('@/hooks/useNotification', () => ({
  useNotification: () => ({
    notification: null,
    showNotification: mocks.showNotification,
    hideNotification: vi.fn(),
  }),
  NotificationToast: () => null,
}));

const FAKE_PASSWORD = ['not', 'a', 'secret', '1A'].join('-');
const signedInUser = { uid: 'user-1', email: 'manager@example.com', metadata: {} };

function mockAuth(overrides: Record<string, unknown> = {}) {
  vi.mocked(useAuth).mockReturnValue({
    user: null,
    loading: false,
    login: vi.fn().mockResolvedValue(undefined),
    signup: vi.fn().mockResolvedValue(undefined),
    logout: vi.fn().mockResolvedValue(undefined),
    loginWithGoogle: vi.fn(),
    loginWithFacebook: vi.fn(),
    loginWithApple: vi.fn(),
    refreshIdToken: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  } as unknown as ReturnType<typeof useAuth>);
}

beforeEach(() => {
  vi.clearAllMocks();
  window.sessionStorage.clear();
});
afterEach(() => window.history.replaceState(null, '', '/'));

describe.each([
  ['Google', 'loginWithGoogle'],
  ['Facebook', 'loginWithFacebook'],
  ['Apple', 'loginWithApple'],
])('Continue with %s', (label, method) => {
  const others = ['Google', 'Facebook', 'Apple'].filter((name) => name !== label);
  const button = (name: string) => screen.getByRole('button', { name: `Continue with ${name}` });

  it('opens the provider on the tap, holds only its own button, then goes on', async () => {
    let finish!: () => void;
    const signIn = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    mockAuth({ [method]: signIn });
    render(<AuthForm nextUrl="/leagues/abc" />);

    const target = button(label);
    act(() => {
      target.click();
      // No wait before this call: Safari blocks a pop-up opened after one.
      expect(signIn).toHaveBeenCalledTimes(1);
    });

    expect(
      screen.getByRole('button', { name: new RegExp(`Signing in with ${label}`) })
    ).toBeDisabled();
    for (const other of others) expect(button(other)).toBeEnabled();

    await act(async () => finish());
    expect(mocks.showNotification).toHaveBeenCalledWith('success', `Signed in with ${label}.`);
    expect(mocks.replace).toHaveBeenCalledWith('/leagues/abc');
    expect(button(label)).toBeEnabled();
  });

  it('shows a refusal and lets the coach try again', async () => {
    mockAuth({ [method]: vi.fn().mockRejectedValue({ code: 'auth/popup-blocked' }) });
    render(<AuthForm nextUrl="/leagues/abc" />);

    await userEvent.setup().click(button(label));

    expect(await screen.findByRole('alert')).toHaveTextContent('Your browser blocked');
    expect(button(label)).toBeEnabled();
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it('asks for the authenticator code when the account needs one', async () => {
    mockAuth({
      [method]: vi.fn().mockRejectedValue({ code: 'auth/multi-factor-auth-required' }),
      getMfaResolver: () => ({ hints: [{ uid: 'totp-1', factorId: 'totp' }] }),
      completeTotpSignIn: vi.fn(),
    });
    render(<AuthForm nextUrl="/leagues/abc" />);

    await userEvent.setup().click(button(label));

    expect(await screen.findByLabelText('Authenticator code')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(mocks.replace).not.toHaveBeenCalled();
  });
});

describe('league import carried through sign-in', () => {
  const importHash = encodeMigrationImportHash({
    teams: [{ teamName: 'Magpies' }, { teamName: 'Hawks' }],
  });

  async function signIn(nextUrl: string) {
    mockAuth();
    render(<AuthForm nextUrl={nextUrl} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText('Email address'), 'manager@example.com');
    await user.type(screen.getByLabelText('Password'), FAKE_PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Sign In' }));
  }

  function arriveSignedIn(nextUrl: string) {
    mockAuth({ user: signedInUser });
    render(<AuthForm nextUrl={nextUrl} autoRedirectIfAuthenticated />);
  }

  it('keeps the import for the page after sign-in', () => {
    window.history.replaceState(null, '', `/login${importHash}`);
    mockAuth();
    render(<AuthForm nextUrl="/leagues/new" />);

    expect(consumePendingMigrationImportHash()?.slots).toHaveLength(2);
  });

  describe.each([
    ['after signing in', signIn],
    ['when already signed in', arriveSignedIn],
  ])('%s', (_when, arrive) => {
    it.each([
      ['adds the import to the destination', '/leagues/new', importHash, importHash],
      ["keeps the destination's own hash", '/leagues/new#rules', importHash, ''],
      ['drops any other hash', '/leagues/new', '#section', ''],
    ])('%s', async (_what, nextUrl, hash, added) => {
      window.history.replaceState(null, '', `/login${hash}`);
      await arrive(nextUrl);
      await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith(`${nextUrl}${added}`));
      expect(mocks.replace).toHaveBeenCalledTimes(1);
    });
  });
});

describe('field errors', () => {
  it('waits for the field to be left, follows typing, and clears on a mode switch', async () => {
    mockAuth();
    render(<AuthForm />);
    const user = userEvent.setup();

    await user.type(screen.getByLabelText('Password'), 'abc');
    await user.click(screen.getByLabelText('Email address'));
    await user.type(screen.getByLabelText('Email address'), 'manager');
    expect(screen.queryByText('Enter a valid email address')).not.toBeInTheDocument();
    await user.tab();
    expect(screen.getByText('Enter a valid email address')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Email address'), '@example.com');
    expect(screen.queryByText('Enter a valid email address')).not.toBeInTheDocument();

    await user.clear(screen.getByLabelText('Password'));
    await user.click(screen.getByLabelText('Email address'));
    expect(screen.getByText('Password is required')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Sign up' }));
    expect(screen.queryByText('Password is required')).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Password'), 'abc');
    await user.tab();
    expect(screen.getByText('Password must be at least 6 characters')).toBeInTheDocument();
  });
});
