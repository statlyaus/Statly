import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import WaiverFAABSystem, {
  type WaiverClaimSubmitResult,
} from '@/components/waivers/WaiverFAABSystem';

vi.mock('@/lib/timezone', () => ({
  formatInTimezone: (value: Date | string) => new Date(value).toISOString(),
  getBrowserTimeZone: () => 'Australia/Melbourne',
}));

const player = {
  id: 'player-1',
  name: 'Darcy Cameron',
  team: 'COL',
  position: 'RUC',
  statlyZScore: 6.85,
  stats: { goals: 0.2, tackles: 4.8, inside50s: 1.1 },
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function placeBid(
  user: ReturnType<typeof userEvent.setup>,
  bid: string
): Promise<HTMLElement> {
  const table = screen.getByRole('table', { name: 'Available waiver players' });
  await user.click(within(table).getByRole('button', { name: 'Claim Darcy Cameron' }));
  const bidInput = within(table).getByLabelText('FAAB bid');
  fireEvent.change(bidInput, { target: { value: bid } });
  await user.click(within(table).getByRole('button', { name: 'Submit claim for Darcy Cameron' }));
  await user.click(
    within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Place bid' })
  );
  return table;
}

describe('WaiverFAABSystem claim submission', () => {
  it('keeps the bid and shows the server error when the claim fails', async () => {
    const user = userEvent.setup();
    const onSubmitClaim = vi.fn(async (): Promise<WaiverClaimSubmitResult> => ({
      ok: false,
      error: 'Insufficient FAAB remaining',
    }));

    render(
      <WaiverFAABSystem
        playerPool={{
          availablePlayers: [player],
          selectedCategories: ['goals', 'tackles', 'inside50s'],
        }}
        budget={{ currentBalance: 75, totalBudget: 100 }}
        actions={{ onSubmitClaim }}
      />
    );

    const table = await placeBid(user, '12');

    expect(await screen.findByRole('alert')).toHaveTextContent('Insufficient FAAB remaining');
    expect(onSubmitClaim).toHaveBeenCalledWith(expect.objectContaining({ bidAmount: 12 }));
    expect(within(table).getByLabelText('FAAB bid')).toHaveValue(12);
    expect(
      within(table).getByRole('button', { name: 'Submit claim for Darcy Cameron' })
    ).toBeEnabled();
  });

  it('lists the players but offers no claim while the league is closed', () => {
    render(
      <WaiverFAABSystem
        playerPool={{
          availablePlayers: [player],
          selectedCategories: ['goals', 'tackles', 'inside50s'],
          initialPlayerId: player.id,
        }}
        actions={{ onSubmitClaim: vi.fn(), onAddFreeAgent: vi.fn() }}
        closed
      />
    );

    const table = screen.getByRole('table', { name: 'Available waiver players' });
    expect(within(table).getByText('Darcy Cameron')).toBeInTheDocument();
    expect(within(table).getByText('Closed')).toBeInTheDocument();
    expect(within(table).queryByRole('button', { name: /claim|add/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/claim available free agents/i)).not.toBeInTheDocument();
  });

  it('shows a pending state, then the claim the server stored, before resetting the form', async () => {
    const user = userEvent.setup();
    const response = deferred<WaiverClaimSubmitResult>();
    const onSubmitClaim = vi.fn(() => response.promise);

    render(
      <WaiverFAABSystem
        playerPool={{
          availablePlayers: [player],
          selectedCategories: ['goals', 'tackles', 'inside50s'],
        }}
        budget={{ currentBalance: 75, totalBudget: 100 }}
        actions={{ onSubmitClaim }}
      />
    );

    const table = await placeBid(user, '9');

    const pendingButton = within(table).getByRole('button', {
      name: 'Submit claim for Darcy Cameron',
    });
    expect(pendingButton).toBeDisabled();
    expect(pendingButton).toHaveTextContent('Submitting');
    expect(within(table).getByLabelText('FAAB bid')).toHaveValue(9);
    expect(screen.queryByText(/Claim stored/)).toBeNull();

    response.resolve({
      ok: true,
      claim: { id: 'claim-7', playerName: 'Darcy Cameron', bidAmount: 9 },
    });

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Claim stored: Darcy Cameron, bid $9.'
    );
    expect(within(table).queryByLabelText('FAAB bid')).toBeNull();
  });

  it('shows the balance as unavailable and blocks bids when it fails to load', async () => {
    const user = userEvent.setup();
    const onSubmitClaim = vi.fn();

    render(
      <WaiverFAABSystem
        playerPool={{
          availablePlayers: [player],
          selectedCategories: ['goals', 'tackles', 'inside50s'],
        }}
        budget={{ totalBudget: 100 }}
        actions={{ onSubmitClaim }}
      />
    );

    expect(screen.getByText('Unavailable')).toBeInTheDocument();
    expect(screen.queryByText('$100')).toBeNull();

    const table = screen.getByRole('table', { name: 'Available waiver players' });
    await user.click(within(table).getByRole('button', { name: 'Claim Darcy Cameron' }));
    expect(
      within(table).getByRole('button', { name: 'Submit claim for Darcy Cameron' })
    ).toBeDisabled();
    expect(within(table).getByText(/FAAB balance is unavailable/)).toBeInTheDocument();
    expect(onSubmitClaim).not.toHaveBeenCalled();
  });

  it('shows waiver priority, hides the FAAB bid field, and submits rolling-priority claims without a bid', async () => {
    const user = userEvent.setup();
    const onSubmitClaim = vi.fn(
      async (_claim: Record<string, unknown>): Promise<WaiverClaimSubmitResult> => ({
        ok: true,
        claim: { id: 'claim-9', playerName: 'Darcy Cameron' },
      })
    );

    render(
      <WaiverFAABSystem
        playerPool={{
          availablePlayers: [player],
          selectedCategories: ['goals', 'tackles', 'inside50s'],
        }}
        budget={{ waiverSystem: 'PRIORITY', waiverPriority: 3 }}
        actions={{ onSubmitClaim }}
      />
    );

    expect(screen.getByText('Waiver priority')).toBeInTheDocument();
    expect(screen.getByText('#3')).toBeInTheDocument();
    expect(screen.getByText('Pending claims')).toBeInTheDocument();
    expect(screen.queryByText('Unavailable')).toBeNull();

    const table = screen.getByRole('table', { name: 'Available waiver players' });
    await user.click(within(table).getByRole('button', { name: 'Claim Darcy Cameron' }));
    expect(within(table).queryByLabelText('FAAB bid')).toBeNull();
    await user.click(within(table).getByRole('button', { name: 'Submit claim for Darcy Cameron' }));

    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent('Claim Darcy Cameron?');
    expect(dialog).toHaveTextContent('Uses your #3 waiver priority.');
    await user.click(within(dialog).getByRole('button', { name: 'Submit claim' }));

    expect(onSubmitClaim).toHaveBeenCalledWith(
      expect.objectContaining({ playerId: 'player-1', playerName: 'Darcy Cameron' })
    );
    expect(onSubmitClaim.mock.calls[0]?.[0]).not.toHaveProperty('bidAmount');
    expect(await screen.findByRole('status')).toHaveTextContent('Claim stored: Darcy Cameron.');
  });

  it('shows bid amounts in My claims and renders all loaded activity items without truncating at 8', () => {
    const activityItems = Array.from({ length: 12 }, (_, index) => ({
      id: `activity-${index + 1}`,
      leagueId: 'league-1',
      type: 'waiver-successful' as const,
      timestamp: new Date('2026-10-03T09:30:00.000Z'),
      teamName: `Team ${index + 1}`,
      playerName: `Player ${index + 1}`,
    }));

    render(
      <WaiverFAABSystem
        playerPool={{
          availablePlayers: [player],
          selectedCategories: ['goals', 'tackles', 'inside50s'],
        }}
        budget={{ currentBalance: 75, totalBudget: 100 }}
        userClaims={[
          {
            id: 'claim-1',
            playerId: 'player-1',
            playerName: 'Darcy Cameron',
            playerPosition: 'RUC',
            playerTeam: 'COL',
            bidAmount: 14,
            priority: 1,
            status: 'pending',
            submittedAt: new Date('2026-10-03T09:30:00.000Z'),
            userId: 'user-1',
            userName: 'You',
          },
        ]}
        activityItems={activityItems}
      />
    );

    const claimsSection = screen.getByRole('region', { name: 'My claims' });
    expect(within(claimsSection).getByText(/\$14 bid/)).toBeInTheDocument();

    const activitySection = screen.getByRole('region', { name: 'League activity' });
    expect(within(activitySection).getAllByRole('listitem')).toHaveLength(12);
    expect(within(activitySection).getByText('Team 12 claimed Player 12')).toBeInTheDocument();
  });

  it('shows the loading state, not Unavailable, while the first balance load is in flight', async () => {
    const user = userEvent.setup();

    render(
      <WaiverFAABSystem
        playerPool={{
          availablePlayers: [player],
          selectedCategories: ['goals', 'tackles', 'inside50s'],
        }}
        budget={{ balanceStatus: 'loading' }}
        actions={{ onSubmitClaim: vi.fn() }}
      />
    );

    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(screen.queryByText('Unavailable')).toBeNull();
    expect(screen.queryByText('Not used')).toBeNull();

    const table = screen.getByRole('table', { name: 'Available waiver players' });
    await user.click(within(table).getByRole('button', { name: 'Claim Darcy Cameron' }));
    expect(
      within(table).getByRole('button', { name: 'Submit claim for Darcy Cameron' })
    ).toBeDisabled();
  });

  it('shows Unavailable when the waiver data failed before the league settings loaded', () => {
    render(
      <WaiverFAABSystem
        playerPool={{
          availablePlayers: [player],
          selectedCategories: ['goals', 'tackles', 'inside50s'],
        }}
        budget={{ balanceStatus: 'failed' }}
      />
    );

    expect(screen.getByText('Unavailable')).toBeInTheDocument();
  });
  describe('opened from a player page link', () => {
    const other = { ...player, id: 'player-2', name: 'Nick Daicos', position: 'MID' };
    const onSubmitClaim = vi.fn(async (): Promise<WaiverClaimSubmitResult> => ({
      ok: true,
      claim: { id: 'claim-1', playerName: 'Darcy Cameron', bidAmount: 9 },
    }));
    const page = (initialPlayerId = player.id, availablePlayers = [player, other]) => (
      <WaiverFAABSystem
        playerPool={{
          availablePlayers,
          selectedCategories: ['goals'],
          initialPlayerId,
        }}
        budget={{ currentBalance: 75, totalBudget: 100 }}
        actions={{ onSubmitClaim }}
      />
    );
    const claimFor = (name: string) =>
      screen.queryByRole('button', { name: `Submit claim for ${name}` });

    it('fills the form with the linked player once he is in the list', () => {
      const { rerender } = render(page(player.id, []));
      rerender(page());

      expect(claimFor('Darcy Cameron')).toBeInTheDocument();
      expect(screen.getByLabelText('Search players')).toHaveValue('Darcy Cameron');
    });

    it('lets the coach choose somebody else', async () => {
      const user = userEvent.setup();
      const { rerender } = render(page());
      await user.clear(screen.getByLabelText('Search players'));
      await user.click(screen.getByRole('button', { name: 'Claim Nick Daicos' }));
      // A refresh hands the page a new list; it is not a new link.
      rerender(page(player.id, [{ ...player }, { ...other }]));

      expect(claimFor('Nick Daicos')).toBeInTheDocument();
      expect(claimFor('Darcy Cameron')).not.toBeInTheDocument();
      expect(screen.getByLabelText('Search players')).toHaveValue('');
    });

    it('keeps a choice made before the linked player had loaded', async () => {
      const user = userEvent.setup();
      const { rerender } = render(page(player.id, [other]));
      await user.click(screen.getByRole('button', { name: 'Claim Nick Daicos' }));
      rerender(page());

      expect(claimFor('Nick Daicos')).toBeInTheDocument();
    });

    it('stays closed after Cancel', async () => {
      const user = userEvent.setup();
      render(page());
      await user.click(
        screen.getByRole('button', { name: 'Cancel claim setup for Darcy Cameron' })
      );

      expect(claimFor('Darcy Cameron')).not.toBeInTheDocument();
    });

    it('stays closed after the claim is stored', async () => {
      const user = userEvent.setup();
      render(page());
      await user.click(screen.getByRole('button', { name: 'Submit claim for Darcy Cameron' }));
      await user.click(
        within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Place bid' })
      );

      expect(await screen.findByRole('status')).toHaveTextContent('Claim stored: Darcy Cameron');
      expect(claimFor('Darcy Cameron')).not.toBeInTheDocument();
    });

    it('fills the form again for a different link', () => {
      const { rerender } = render(page());
      rerender(page(other.id));

      expect(claimFor('Nick Daicos')).toBeInTheDocument();
    });
  });

  it('gives the reason a claim was not awarded, and links each player to their page', () => {
    render(
      <WaiverFAABSystem
        userClaims={[
          {
            id: 'claim-1',
            playerId: 'player-1',
            playerName: 'Darcy Cameron',
            playerPosition: 'RUC',
            playerTeam: 'COL',
            priority: 1,
            status: 'failed',
            reason: 'Player already owned',
            submittedAt: new Date('2026-07-01T00:00:00Z'),
            userId: 'user-1',
            userName: 'You',
          },
        ]}
        activityItems={[
          {
            id: 'activity-1',
            leagueId: 'league-1',
            type: 'waiver-successful',
            playerId: 'player-1',
            playerName: 'Darcy Cameron',
            teamName: 'Beta FC',
            timestamp: new Date('2026-07-01T00:00:00Z'),
          },
        ]}
      />
    );

    const claims = screen.getByRole('region', { name: 'My claims' });
    expect(within(claims).getByText('Not awarded: Player already owned')).toBeInTheDocument();
    expect(within(claims).getByRole('link', { name: 'Darcy Cameron' })).toHaveAttribute(
      'href',
      '/players/player-1'
    );
    const activity = screen.getByRole('region', { name: 'League activity' });
    expect(within(activity).getByRole('listitem')).toHaveTextContent(
      'Beta FC claimed Darcy Cameron'
    );
    expect(within(activity).getByRole('link', { name: 'Darcy Cameron' })).toHaveAttribute(
      'href',
      '/players/player-1'
    );
  });
});
