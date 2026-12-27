import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  user: {
    uid: 'user-1',
    email: 'manager@example.com',
    displayName: 'Alex Manager',
    photoURL: null,
    emailVerified: true,
    providerData: [{ providerId: 'google.com' }],
    metadata: { creationTime: '2026-03-01T00:00:00.000Z' },
  },
  logout: vi.fn(),
  currentUser: null as {
    uid: string;
    email: string;
    providerData: Array<{ providerId: string }>;
  } | null,
  linkWithPopup: vi.fn(),
  enrolledFactors: [] as Array<{
    uid: string;
    factorId: string;
    displayName?: string;
    enrollmentTime?: string;
  }>,
  getSession: vi.fn(),
  enroll: vi.fn(),
  unenroll: vi.fn(),
  generateSecret: vi.fn(),
  assertionForEnrollment: vi.fn(),
  authenticatedFetch: vi.fn(),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    user: mocks.user,
    loading: false,
    logout: mocks.logout,
  }),
}));

vi.mock('@/lib/firebase/clientAuth', () => ({
  get auth() {
    return mocks.currentUser ? { currentUser: mocks.currentUser } : null;
  },
}));

vi.mock('@/lib/authenticatedFetch', () => ({
  authenticatedFetch: mocks.authenticatedFetch,
}));

vi.mock('firebase/auth', () => ({
  OAuthProvider: class MockOAuthProvider {
    providerId: string;
    scopes: string[] = [];
    constructor(providerId: string) {
      this.providerId = providerId;
    }
    addScope(scope: string) {
      this.scopes.push(scope);
    }
  },
  linkWithPopup: mocks.linkWithPopup,
  multiFactor: () => ({
    enrolledFactors: mocks.enrolledFactors,
    getSession: mocks.getSession,
    enroll: mocks.enroll,
    unenroll: mocks.unenroll,
  }),
  TotpMultiFactorGenerator: {
    FACTOR_ID: 'totp',
    generateSecret: mocks.generateSecret,
    assertionForEnrollment: mocks.assertionForEnrollment,
  },
}));

import AccountSettingsClient from './AccountSettingsClient';

describe('AccountSettingsClient', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.currentUser = {
      uid: 'user-1',
      email: 'manager@example.com',
      providerData: [{ providerId: 'google.com' }],
    };
    mocks.enrolledFactors = [];
    mocks.logout.mockResolvedValue(undefined);
    mocks.authenticatedFetch.mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 200 })
    );
  });

  it('renders account details, linked providers, Apple linking, TOTP, and delete account sections', () => {
    render(<AccountSettingsClient />);

    expect(screen.getByRole('heading', { name: 'Account', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('Alex Manager')).toBeInTheDocument();
    expect(screen.getByText('manager@example.com')).toBeInTheDocument();
    expect(screen.getByText('Verified')).toBeInTheDocument();
    expect(screen.getByText('Google')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Link Sign in with Apple' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Set up authenticator app' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete account' })).toBeInTheDocument();
  });

  it('shows a non-crashing fallback for two-factor authentication when Firebase auth is unavailable', () => {
    mocks.currentUser = null;
    render(<AccountSettingsClient />);

    expect(
      screen.getByText('Two-factor authentication is unavailable in local development mode.')
    ).toBeInTheDocument();
  });

  it('links Sign in with Apple for a signed-in user', async () => {
    const user = userEvent.setup();
    mocks.linkWithPopup.mockImplementation(async () => {
      mocks.currentUser?.providerData.push({ providerId: 'apple.com' });
    });

    render(<AccountSettingsClient />);
    await user.click(screen.getByRole('button', { name: 'Link Sign in with Apple' }));

    await waitFor(() => {
      expect(mocks.linkWithPopup).toHaveBeenCalledTimes(1);
      expect(screen.getByText('Sign in with Apple linked to your account.')).toBeInTheDocument();
    });
  });

  it('enrols a TOTP authenticator app using a 6-digit numeric code', async () => {
    const user = userEvent.setup();
    mocks.getSession.mockResolvedValue({ session: 'ok' });
    mocks.generateSecret.mockResolvedValue({
      secretKey: 'JBSWY3DPEHPK3PXP',
      generateQrCodeUrl: () => 'otpauth://totp/Statly:manager@example.com?secret=JBSWY3DPEHPK3PXP',
    });
    mocks.assertionForEnrollment.mockReturnValue({ factorId: 'totp' });
    mocks.enroll.mockImplementation(async () => {
      mocks.enrolledFactors.push({
        uid: 'totp-1',
        factorId: 'totp',
        displayName: 'Authenticator app',
      });
    });

    render(<AccountSettingsClient />);
    await user.click(screen.getByRole('button', { name: 'Set up authenticator app' }));

    expect(await screen.findByText('JBSWY3DPEHPK3PXP')).toBeInTheDocument();
    const codeInput = screen.getByLabelText('2. Enter the 6-digit verification code');
    expect(codeInput).toHaveAttribute('inputmode', 'numeric');
    expect(codeInput).toHaveAttribute('autocomplete', 'one-time-code');

    await user.type(codeInput, '123456');
    await user.click(screen.getByRole('button', { name: 'Enable two-factor authentication' }));

    await waitFor(() => {
      expect(mocks.enroll).toHaveBeenCalledTimes(1);
      expect(screen.getByText('Two-factor authentication turned on.')).toBeInTheDocument();
    });
  });

  it('requires typing DELETE before calling DELETE /api/account', async () => {
    const user = userEvent.setup();
    render(<AccountSettingsClient />);

    await user.click(screen.getByRole('button', { name: 'Delete account' }));
    const confirmInput = screen.getByLabelText('Type DELETE to confirm');
    await user.type(confirmInput, 'wrong');
    await user.click(screen.getAllByRole('button', { name: 'Delete account' })[1]);

    expect(
      await screen.findByText('Type DELETE in capitals to confirm account deletion.')
    ).toBeInTheDocument();
    expect(mocks.authenticatedFetch).not.toHaveBeenCalledWith(
      '/api/account',
      expect.anything(),
      expect.anything()
    );

    await user.click(screen.getByRole('button', { name: 'Delete account' }));
    const secondInput = screen.getByLabelText('Type DELETE to confirm');
    await user.type(secondInput, 'DELETE');
    await user.click(screen.getAllByRole('button', { name: 'Delete account' })[1]);

    await waitFor(() => {
      expect(mocks.authenticatedFetch).toHaveBeenCalledWith(
        '/api/account',
        { method: 'DELETE' },
        'user-1'
      );
      expect(mocks.logout).toHaveBeenCalledTimes(1);
    });
  });
});
