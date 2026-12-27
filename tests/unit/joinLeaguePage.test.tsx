import { act, fireEvent, render, screen } from '@testing-library/react';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { routeRequest as proxy } from '@/proxy';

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

const fetchApiMock = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', () => ({ fetchApi: fetchApiMock }));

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

  it('says a link is dead before asking anyone to sign up for it', async () => {
    navigationMocks.useSearchParams.mockReturnValue(new URLSearchParams({ code: 'AB12CD34' }));
    const refusal = 'Invite link not found or expired. Ask your commissioner for the latest link.';
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 404, json: async () => ({ error: refusal }) })
    );
    try {
      render(<JoinLeaguePage />);
      expect(await screen.findByRole('alert')).toHaveTextContent(refusal);
    } finally {
      vi.unstubAllGlobals();
    }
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

  it('waits for sign-in to resolve before asking anyone to log in', () => {
    authMocks.useAuth.mockReturnValue({ user: null, loading: true });
    navigationMocks.useSearchParams.mockReturnValue(new URLSearchParams({ code: 'AB12CD34' }));
    const { rerender } = render(<JoinLeaguePage />);

    expect(screen.getByRole('status')).toHaveTextContent('Checking your sign-in');
    expect(screen.queryByRole('link', { name: 'Log in' })).not.toBeInTheDocument();

    authMocks.useAuth.mockReturnValue({ user: { uid: 'manager-1' }, loading: false });
    rerender(<JoinLeaguePage />);
    expect(screen.getByLabelText('League code')).toHaveValue('AB12CD34');
  });

  it('links someone who is already in the league to it', async () => {
    authMocks.useAuth.mockReturnValue({ user: { uid: 'manager-1' }, loading: false });
    navigationMocks.useSearchParams.mockReturnValue(new URLSearchParams({ code: 'AB12CD34' }));
    fetchApiMock.mockRejectedValue(
      Object.assign(new Error('You are already in Keepers League.'), {
        status: 400,
        body: { code: 'already-member', leagueId: 'league-1' },
      })
    );
    render(<JoinLeaguePage />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Join league' })));

    expect(screen.getByRole('alert')).toHaveTextContent('You are already in Keepers League.');
    expect(screen.getByRole('link', { name: 'Open league' })).toHaveAttribute(
      'href',
      '/leagues/league-1'
    );
  });

  it('shows any other refusal without a link', async () => {
    authMocks.useAuth.mockReturnValue({ user: { uid: 'manager-1' }, loading: false });
    navigationMocks.useSearchParams.mockReturnValue(new URLSearchParams({ code: 'AB12CD34' }));
    fetchApiMock.mockRejectedValue(
      Object.assign(new Error('League is full'), { status: 400, body: { code: 'league-full' } })
    );
    render(<JoinLeaguePage />);
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Join league' })));

    expect(screen.getByRole('alert')).toHaveTextContent('League is full');
    expect(screen.queryByRole('link', { name: 'Open league' })).not.toBeInTheDocument();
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
