import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  authenticatedFetch: vi.fn(),
  open: vi.fn(),
  leagueId: null as string | null,
}));
vi.mock('@/lib/authenticatedFetch', () => ({ authenticatedFetch: mocks.authenticatedFetch }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { uid: 'user-1' } }) }));
vi.mock('@/components/league/social/LeagueSocialWidgetProvider', () => ({
  useLeagueSocialWidget: () => ({ leagueId: mocks.leagueId, open: mocks.open }),
}));

import { LeagueSocialDiscussButton } from '@/components/league/LeagueSocialDiscussButton';

const context = { type: 'player' as const, id: 'p1', title: 'Nick Daicos' };
const discuss = () => screen.getByRole('button', { name: 'Discuss: Nick Daicos' });

describe('LeagueSocialDiscussButton', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.leagueId = null;
  });

  it('goes straight to the chat of the league already in view', async () => {
    mocks.leagueId = 'league-1';
    render(<LeagueSocialDiscussButton context={context} />);
    await userEvent.click(discuss());

    expect(mocks.open).toHaveBeenCalledExactlyOnceWith({
      leagueId: 'league-1',
      view: 'chat',
      context,
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('asks which league when none is in view, then opens that chat', async () => {
    mocks.authenticatedFetch.mockResolvedValue(
      new Response(
        JSON.stringify({
          leagues: [
            { id: 'league-1', name: 'Footy Friends' },
            { id: 'league-2', name: 'Work League' },
          ],
        })
      )
    );
    render(<LeagueSocialDiscussButton context={context} />);
    await userEvent.click(discuss());
    const dialog = screen.getByRole('dialog', { name: 'Discuss in which league?' });
    await userEvent.click(await within(dialog).findByRole('button', { name: 'Work League' }));

    expect(mocks.open).toHaveBeenCalledExactlyOnceWith({
      leagueId: 'league-2',
      view: 'chat',
      context,
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('offers another try when the leagues did not load', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mocks.authenticatedFetch.mockResolvedValueOnce(new Response('{}', { status: 500 }));
    mocks.authenticatedFetch.mockResolvedValueOnce(new Response(JSON.stringify({ leagues: [] })));
    render(<LeagueSocialDiscussButton context={context} />);
    await userEvent.click(discuss());
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));

    expect(await screen.findByText(/You are not in a league yet/)).toBeInTheDocument();
  });
});
