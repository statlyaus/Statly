import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useAuth } from '@/contexts/AuthContext';
import AuthForm from '@/components/auth/AuthForm';

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

const signedInUser = {
  uid: 'user-1',
  email: 'manager@example.com',
  displayName: 'Manager',
  photoURL: null,
  emailVerified: true,
  metadata: {},
};

function renderSignedIn(logout: () => Promise<void>) {
  vi.mocked(useAuth).mockReturnValue({
    user: signedInUser,
    loading: false,
    login: vi.fn(),
    signup: vi.fn(),
    logout,
    loginWithGoogle: vi.fn(),
    loginWithFacebook: vi.fn(),
    loginWithApple: vi.fn(),
    refreshIdToken: vi.fn().mockResolvedValue(undefined),
  } as unknown as ReturnType<typeof useAuth>);
  render(<AuthForm initialMode="login" />);
}

describe('signing out from the signed-in card', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('says beside the button that sign-out failed and what to do', async () => {
    const logout = vi
      .fn()
      .mockRejectedValueOnce(new Error('Firebase: Error (auth/network-request-failed).'))
      .mockReturnValueOnce(new Promise(() => {}));
    renderSignedIn(logout);

    const button = screen.getByRole('button', { name: 'Sign out' });
    await userEvent.click(button);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent("You're still signed in.");
    expect(alert).toHaveTextContent('Check your connection and try again.');
    expect(alert).not.toHaveTextContent('Firebase');
    expect(button.parentElement).toContainElement(alert);

    await userEvent.click(button);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
