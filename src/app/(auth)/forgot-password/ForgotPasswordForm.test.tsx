import { fireEvent, render, screen } from '@testing-library/react';
import { sendPasswordResetEmail } from 'firebase/auth';
import { vi } from 'vitest';

import ForgotPasswordForm from './ForgotPasswordForm';

vi.mock('firebase/auth', () => ({ sendPasswordResetEmail: vi.fn() }));
vi.mock('@/lib/firebase/clientAuth', () => ({ auth: {} }));

const DAISY_CLASSES =
  /\b(card-body|form-control|label-text|input-bordered|alert-error|alert-success|btn-primary|base-content|bg-base-100)\b/;

function submit(email: string) {
  fireEvent.change(screen.getByLabelText('Email address'), { target: { value: email } });
  fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }));
}

describe('ForgotPasswordForm', () => {
  it('styles the form with Statly tokens rather than unloaded DaisyUI classes', () => {
    const { container } = render(<ForgotPasswordForm />);

    expect(container.innerHTML).not.toMatch(DAISY_CLASSES);
    expect(screen.getByRole('button', { name: 'Send reset link' })).toHaveClass(
      'bg-product-accent'
    );
    expect(screen.getByLabelText('Email address')).toHaveAttribute('autocomplete', 'email');
  });

  it('announces the neutral confirmation after a reset request', async () => {
    vi.mocked(sendPasswordResetEmail).mockResolvedValueOnce(undefined);
    render(<ForgotPasswordForm />);

    submit('manager@example.com');

    expect(await screen.findByRole('status')).toHaveTextContent(
      'If an account exists for this email, a password reset link has been sent.'
    );
  });

  it.each([
    ['auth/network-request-failed', 'Reset link not sent. Check your connection and try again.'],
    ['auth/too-many-requests', 'Too many reset links asked for. Wait a few minutes and try again.'],
    ['auth/internal-error', 'Reset link not sent. Try again in a few minutes.'],
  ])('says what went wrong for %s', async (code, message) => {
    vi.mocked(sendPasswordResetEmail).mockRejectedValueOnce(Object.assign(new Error(), { code }));
    render(<ForgotPasswordForm />);

    submit('manager@example.com');

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });

  it('does not say when an email has no account', async () => {
    vi.mocked(sendPasswordResetEmail).mockRejectedValueOnce(
      Object.assign(new Error(), { code: 'auth/user-not-found' })
    );
    render(<ForgotPasswordForm />);

    submit('nobody@example.com');

    expect(await screen.findByRole('status')).toHaveTextContent(/If an account exists/);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
