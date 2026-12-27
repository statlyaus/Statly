import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fetchApi = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api', () => ({ fetchApi }));

import DraftControls from '@/components/draft/DraftControls';

const lastPick = { overall: 7, playerName: 'Nick Daicos', teamName: 'Team Two' };
const controls = (props: Partial<Parameters<typeof DraftControls>[0]> = {}) => (
  <DraftControls
    draftId="draft-1"
    draftStatus="PAUSED"
    isLeagueOwner
    lastPick={lastPick}
    {...props}
  />
);

describe('undoing the last pick', () => {
  beforeEach(() => {
    fetchApi.mockReset();
  });

  it('names the pick, the player and the team before it acts, then says what happens next', async () => {
    fetchApi.mockResolvedValue({});
    render(controls());
    await userEvent.click(screen.getByRole('button', { name: 'Undo pick 7' }));
    const question = screen.getByRole('alertdialog', { name: 'Undo pick 7?' });
    expect(question).toHaveTextContent(
      'Nick Daicos goes back in the player pool, and Team Two picks again'
    );
    expect(fetchApi).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole('button', { name: 'Undo pick' }));
    expect(fetchApi).toHaveBeenCalledWith('drafts/draft-1/undo-pick', {
      method: 'POST',
      body: JSON.stringify({ overall: 7 }),
    });
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Pick 7 undone. Team Two picks again when you resume.'
      )
    );
  });

  it('shows why a refused undo did nothing', async () => {
    fetchApi.mockRejectedValue(
      new Error('The last pick has changed. Check the board and try again.')
    );
    render(controls());
    await userEvent.click(screen.getByRole('button', { name: 'Undo pick 7' }));
    await userEvent.click(screen.getByRole('button', { name: 'Undo pick' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The last pick has changed.');
  });

  it('is offered only to a commissioner, in a paused draft with a pick to undo', () => {
    const undo = () => screen.queryByRole('button', { name: /^Undo pick/ });
    const { rerender } = render(controls({ draftStatus: 'LIVE' }));
    expect(undo()).toBeNull();
    rerender(controls({ lastPick: null }));
    expect(undo()).toBeNull();
    rerender(controls({ isLeagueOwner: false }));
    expect(undo()).toBeNull();
  });
});
