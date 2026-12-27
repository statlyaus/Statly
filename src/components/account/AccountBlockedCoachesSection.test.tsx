import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { authenticatedFetch } = vi.hoisted(() => ({ authenticatedFetch: vi.fn() }));
vi.mock('@/lib/authenticatedFetch', () => ({ authenticatedFetch }));

import { AccountBlockedCoachesSection } from './AccountBlockedCoachesSection';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const coach = {
  id: 'block-1',
  displayName: 'Alex Coach',
  teamNames: ['Magpies', 'Hawks'],
  blockedAt: '2026-12-26T00:00:00.000Z',
};
const list = () => json({ success: true, data: { blocks: [coach] } });

describe('AccountBlockedCoachesSection', () => {
  beforeEach(() => authenticatedFetch.mockReset());

  it('lists the blocked coaches and unblocks one, leaving focus on the heading', async () => {
    const user = userEvent.setup();
    authenticatedFetch.mockResolvedValueOnce(list());
    render(<AccountBlockedCoachesSection />);
    expect(await screen.findByText('Magpies, Hawks')).toBeInTheDocument();

    authenticatedFetch.mockResolvedValueOnce(json({ success: true, data: { id: 'block-1' } }));
    await user.click(screen.getByRole('button', { name: 'Unblock Alex Coach' }));

    expect(authenticatedFetch).toHaveBeenLastCalledWith('/api/account/blocks/block-1', {
      method: 'DELETE',
    });
    expect(await screen.findByText('Alex Coach is unblocked.')).toBeInTheDocument();
    expect(screen.getByText('You have not blocked anyone.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Blocked coaches' })).toHaveFocus();
  });

  it('keeps a coach on the list when they could not be unblocked', async () => {
    const user = userEvent.setup();
    authenticatedFetch.mockResolvedValueOnce(list());
    render(<AccountBlockedCoachesSection />);
    await screen.findByRole('button', { name: 'Unblock Alex Coach' });

    authenticatedFetch.mockResolvedValueOnce(json({ error: { message: 'Try again.' } }, 500));
    await user.click(screen.getByRole('button', { name: 'Unblock Alex Coach' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Alex Coach is still blocked. Try again.'
    );
    expect(screen.getByRole('button', { name: 'Unblock Alex Coach' })).toBeEnabled();
  });

  it('offers another try when the list does not load', async () => {
    const user = userEvent.setup();
    authenticatedFetch.mockResolvedValueOnce(json({}, 500));
    render(<AccountBlockedCoachesSection />);
    expect(await screen.findByRole('alert')).toHaveTextContent('could not load');

    authenticatedFetch.mockResolvedValueOnce(list());
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'Unblock Alex Coach' })).toBeInTheDocument();
  });
});
