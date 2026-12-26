import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import LeaguePageClient from '@/app/(app)/leagues/[id]/LeaguePageClient';

const mocks = vi.hoisted(() => ({ authenticatedFetch: vi.fn() }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'user-1' } }) }));
vi.mock('@/lib/authenticatedFetch', () => ({ authenticatedFetch: mocks.authenticatedFetch }));
vi.mock('@/components/league/LeagueTabs', () => ({ default: () => <p>League tabs</p> }));

const message = 'This league could not be loaded. Try again in a moment.';

describe('league page retry', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['a server failure', () => Promise.resolve(new Response('{}', { status: 500 }))],
    ['a dropped connection', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('keeps the raw reason for %s in the console', async (_label, answer) => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.authenticatedFetch.mockImplementation(answer);
    render(<LeaguePageClient league={null} members={[]} leagueId="league-1" errorMsg="Down." />);

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByText(/status 500|Failed to fetch/)).not.toBeInTheDocument();
    expect(logged).toHaveBeenCalledWith('League could not be loaded', expect.any(Error));
  });
});
