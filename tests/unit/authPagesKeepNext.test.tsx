import { render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { requestHeaders } = vi.hoisted(() => ({ requestHeaders: new Headers() }));
vi.mock('next/headers', () => ({ headers: async () => requestHeaders }));

vi.mock('@/components/auth/AuthForm', () => ({
  default: ({ nextUrl }: { nextUrl?: string }) => <div data-testid="form">{nextUrl}</div>,
}));
vi.mock('next/image', () => ({
  default: ({ alt }: { alt: string }) => <span role="img" aria-label={alt} />,
}));

vi.mock('@/app/(auth)/forgot-password/ForgotPasswordForm', () => ({
  default: () => <div>forgot password form</div>,
}));

import ForgotPasswordPage from '@/app/(auth)/forgot-password/page';
import LoginPage from '@/app/(auth)/login/page';
import RegisterPage from '@/app/(auth)/register/page';

async function renderPage(
  page: typeof LoginPage | typeof RegisterPage | typeof ForgotPasswordPage,
  params: Record<string, string>
) {
  render((await page({ searchParams: Promise.resolve(params) })) as ReactElement);
}

const inviteNext = '/leagues/join?code=ABC123';

beforeEach(() => requestHeaders.set('host', 'fantasy.statly.com.au'));

describe('sign-in with no destination', () => {
  it('goes to the tipping hub from the Tipping site, in tipping words', async () => {
    requestHeaders.set('host', 'tipping.statly.com.au');
    await renderPage(LoginPage, {});

    expect(screen.getByTestId('form')).toHaveTextContent('/tipping/hub');
    expect(screen.getByRole('complementary', { name: 'About Statly Tipping' })).toBeInTheDocument();
    expect(screen.queryByText(/fantasy|draft/i)).not.toBeInTheDocument();
  });

  it('keeps an asked-for destination on the Tipping site', async () => {
    requestHeaders.set('host', 'tipping.statly.com.au');
    await renderPage(LoginPage, { next: '/tipping/comps?code=ABC123' });

    expect(screen.getByTestId('form')).toHaveTextContent('/tipping/comps?code=ABC123');
  });

  it('leaves the default to the form on the Fantasy site', async () => {
    await renderPage(LoginPage, {});

    expect(screen.getByTestId('form')).toBeEmptyDOMElement();
    expect(screen.getByRole('complementary', { name: 'About Statly Fantasy' })).toBeInTheDocument();
  });
});

describe('sign-in and sign-up cross-links', () => {
  it('carries the invite destination from sign-in to sign-up', async () => {
    await renderPage(LoginPage, { next: inviteNext });

    expect(screen.getByRole('link', { name: /Sign up/ })).toHaveAttribute(
      'href',
      `/register?next=${encodeURIComponent(inviteNext)}`
    );
  });

  it('carries the invite destination from sign-up back to sign-in', async () => {
    await renderPage(RegisterPage, { next: inviteNext });

    expect(screen.getByRole('link', { name: /Sign in/ })).toHaveAttribute(
      'href',
      `/login?next=${encodeURIComponent(inviteNext)}`
    );
  });

  it.each(['https://evil.example/', '//evil.example', '/\\evil.example'])(
    'drops an off-site destination %s instead of passing it on',
    async (next) => {
      await renderPage(LoginPage, { next });

      expect(screen.getByRole('link', { name: /Sign up/ })).toHaveAttribute('href', '/register');
    }
  );

  it('links plainly when there is no destination', async () => {
    await renderPage(RegisterPage, {});

    expect(screen.getByRole('link', { name: /Sign in/ })).toHaveAttribute('href', '/login');
  });

  it('carries the destination through forgot-password and back to sign-in', async () => {
    await renderPage(LoginPage, { next: inviteNext });
    expect(screen.getByRole('link', { name: /Forgot password/ })).toHaveAttribute(
      'href',
      `/forgot-password?next=${encodeURIComponent(inviteNext)}`
    );
  });

  it('preserves next on the forgot-password back to sign-in link', async () => {
    await renderPage(ForgotPasswordPage, { next: inviteNext });
    expect(screen.getByRole('link', { name: /Back to sign in/ })).toHaveAttribute(
      'href',
      `/login?next=${encodeURIComponent(inviteNext)}`
    );
  });
});
