import { fireEvent, render, screen } from '@testing-library/react';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { proxy } from '@/proxy';

const authMocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
}));

const navigationMocks = vi.hoisted(() => ({
  useRouter: vi.fn(),
  useSearchParams: vi.fn(),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: authMocks.useAuth,
}));

vi.mock('next/navigation', () => ({
  useRouter: navigationMocks.useRouter,
  useSearchParams: navigationMocks.useSearchParams,
}));

import JoinLeaguePage from '../../src/app/(app)/leagues/join/page';

describe('JoinLeaguePage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authMocks.useAuth.mockReturnValue({ user: null });
    navigationMocks.useRouter.mockReturnValue({ push: vi.fn(), replace: vi.fn() });
  });

  it('preserves normalized invite code and team name through login', () => {
    navigationMocks.useSearchParams.mockReturnValue(
      new URLSearchParams({ code: 'ab12-cd34', team: 'Robbo Rockets' })
    );

    render(<JoinLeaguePage />);

    const loginHref = screen.getByRole('link', { name: 'Log in' }).getAttribute('href');
    expect(loginHref).toBeTruthy();

    const loginUrl = new URL(loginHref ?? '', 'https://statly.test');
    const next = loginUrl.searchParams.get('next');
    expect(next).toBeTruthy();

    const nextUrl = new URL(next ?? '', 'https://statly.test');
    expect(nextUrl.pathname).toBe('/leagues/join');
    expect(nextUrl.searchParams.get('code')).toBe('AB12CD34');
    expect(nextUrl.searchParams.get('team')).toBe('Robbo Rockets');
    expect(screen.getByText('AB12CD34')).toBeInTheDocument();
  });

  it('allows unauthenticated access to /leagues/join in proxy while keeping /leagues protected', () => {
    const joinResponse = proxy(
      new NextRequest('https://fantasy.statly.com.au/leagues/join?code=AB12CD34', {
        headers: { host: 'fantasy.statly.com.au' },
      })
    );
    expect(joinResponse.status).toBe(200);
    expect(joinResponse.headers.get('location')).toBeNull();

    const leaguesResponse = proxy(
      new NextRequest('https://fantasy.statly.com.au/leagues', {
        headers: { host: 'fantasy.statly.com.au' },
      })
    );
    expect(leaguesResponse.status).toBe(307);
    expect(leaguesResponse.headers.get('location')).toContain('/login?next=%2Fleagues');
  });

  it('takes the code out of a pasted invite link', () => {
    authMocks.useAuth.mockReturnValue({ user: { uid: 'manager-1' } });
    navigationMocks.useSearchParams.mockReturnValue(new URLSearchParams());
    render(<JoinLeaguePage />);

    const codeField = screen.getByLabelText('League code');
    fireEvent.change(codeField, {
      target: { value: 'https://statly.com.au/leagues/join?code=join1234' },
    });

    expect(codeField).toHaveValue('JOIN1234');
  });

  it('keeps Join league unavailable until the code has all 8 characters', () => {
    authMocks.useAuth.mockReturnValue({ user: { uid: 'manager-1' } });
    navigationMocks.useSearchParams.mockReturnValue(new URLSearchParams());
    render(<JoinLeaguePage />);

    const codeField = screen.getByLabelText('League code');
    const join = screen.getByRole('button', { name: 'Join league' });

    fireEvent.change(codeField, { target: { value: 'ABCD123' } });
    expect(join).toBeDisabled();

    fireEvent.change(codeField, { target: { value: 'ABCD1234' } });
    expect(join).toBeEnabled();
  });
});
