import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import WaiverFAABSystem, {
  type WaiverClaimSubmitResult,
} from '@/components/waivers/WaiverFAABSystem';
import type { WaiverClaim } from '@/components/waivers/waiverHelpers';

const player = { id: 'player-1', name: 'Darcy Cameron', team: 'COL', position: 'RUC' };
const playerPool = { availablePlayers: [player] };
// 6 am in Melbourne on Monday 28 December.
const SETTLES_AT = new Date('2026-12-27T19:00:00.000Z');

const claim = (overrides: Partial<WaiverClaim> = {}): WaiverClaim => ({
  id: 'claim-1',
  playerId: 'player-9',
  playerName: 'Harris Andrews',
  playerPosition: 'DEF',
  playerTeam: 'BL',
  bidAmount: 10,
  priority: 1,
  status: 'pending',
  submittedAt: new Date('2026-12-26T01:30:00.000Z'),
  userId: 'user-1',
  userName: 'You',
  ...overrides,
});

const stored = vi.fn(async (): Promise<WaiverClaimSubmitResult> => ({
  ok: true,
  claim: { id: 'claim-7', playerName: 'Darcy Cameron', bidAmount: 9, settlesAt: SETTLES_AT },
}));

async function submitBid(user: ReturnType<typeof userEvent.setup>, bid: string) {
  await user.click(screen.getByRole('button', { name: 'Claim Darcy Cameron' }));
  await user.clear(screen.getByLabelText('FAAB bid'));
  await user.type(screen.getByLabelText('FAAB bid'), bid);
  await user.click(screen.getByRole('button', { name: 'Submit claim for Darcy Cameron' }));
}

describe('what the waivers page tells a coach', () => {
  it('takes pending bids off the balance it promises', async () => {
    const user = userEvent.setup();
    render(
      <WaiverFAABSystem
        playerPool={playerPool}
        budget={{ currentBalance: 100, pendingBids: 50, totalBudget: 100 }}
        actions={{ onSubmitClaim: stored }}
      />
    );

    await submitBid(user, '20');

    expect(screen.getByRole('alertdialog')).toHaveTextContent(
      'FAAB left if this and your pending bids all win: $30.'
    );
  });

  it('refuses a bid the pending ones have already used up, and says so', async () => {
    const user = userEvent.setup();
    const onSubmitClaim = vi.fn(stored);
    render(
      <WaiverFAABSystem
        playerPool={playerPool}
        budget={{ currentBalance: 100, pendingBids: 50, totalBudget: 100 }}
        actions={{ onSubmitClaim }}
      />
    );

    await submitBid(user, '60');

    expect(screen.getByRole('alert')).toHaveTextContent(
      'You can bid up to $50. Your pending bids hold the other $50.'
    );
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(onSubmitClaim).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('FAAB bid'), '{Backspace}');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says so when pending bids hold the whole balance', async () => {
    const user = userEvent.setup();
    render(
      <WaiverFAABSystem
        playerPool={playerPool}
        budget={{ currentBalance: 100, pendingBids: 100, totalBudget: 100 }}
        actions={{ onSubmitClaim: stored }}
      />
    );

    await submitBid(user, '1');

    expect(screen.getByRole('alert')).toHaveTextContent(
      'You have no FAAB left to bid. Your pending bids hold $100.'
    );
  });

  it('names the day a stored claim is decided', async () => {
    const user = userEvent.setup();
    render(
      <WaiverFAABSystem
        playerPool={playerPool}
        budget={{ currentBalance: 100, totalBudget: 100 }}
        actions={{ onSubmitClaim: stored }}
        timeZone="Australia/Melbourne"
      />
    );

    await submitBid(user, '9');
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Place bid' })
    );

    expect((await screen.findByRole('status')).textContent).toMatch(
      /^Claim stored: Darcy Cameron, bid \$9\. Decision due Mon,? 28 Dec,? 6:00\sam AEDT\.$/
    );
  });

  it('lists the day a pending claim is decided', () => {
    render(
      <WaiverFAABSystem
        userClaims={[claim({ settlesAt: SETTLES_AT })]}
        timeZone="Australia/Melbourne"
      />
    );

    expect(screen.getByText(/^Decision due Mon,? 28 Dec,? 6:00\sam AEDT$/)).toBeInTheDocument();
  });

  it('calls a cancelled claim cancelled, not failed', () => {
    render(<WaiverFAABSystem userClaims={[claim({ status: 'cancelled' })]} />);

    expect(screen.getByText('Cancelled')).toBeInTheDocument();
    expect(screen.queryByText('Failed')).not.toBeInTheDocument();
  });

  it('drops the stored message once a claim is cancelled', async () => {
    const user = userEvent.setup();
    render(
      <WaiverFAABSystem
        playerPool={playerPool}
        budget={{ currentBalance: 100, totalBudget: 100 }}
        userClaims={[claim()]}
        actions={{ onSubmitClaim: stored, onCancelClaim: vi.fn().mockResolvedValue({ ok: true }) }}
      />
    );
    await submitBid(user, '9');
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Place bid' })
    );
    expect(await screen.findByText(/^Claim stored/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Cancel claim for Harris Andrews' }));
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Cancel claim' })
    );

    expect(screen.queryByText(/^Claim stored/)).not.toBeInTheDocument();
  });

  it('says nothing about the waiver system until it knows which one the league uses', () => {
    const { rerender } = render(<WaiverFAABSystem budget={{ balanceStatus: 'loading' }} />);
    expect(screen.queryByText(/Rolling priority league/)).not.toBeInTheDocument();

    rerender(<WaiverFAABSystem budget={{ balanceStatus: 'loaded', waiverSystem: 'FAAB' }} />);
    expect(screen.getByText(/FAAB bidding league/)).toBeInTheDocument();
  });

  it('counts nobody while the first list is on its way', () => {
    render(
      <WaiverFAABSystem
        playerPool={{ searchStatus: 'searching' }}
        budget={{ balanceStatus: 'loading' }}
      />
    );

    expect(screen.getByText('Loading free agents…')).toBeInTheDocument();
    expect(screen.getByText('Pool').nextElementSibling).toHaveTextContent('–');
  });

  it('counts the whole pool, not only the rows loaded so far', () => {
    render(
      <WaiverFAABSystem
        playerPool={{
          ...playerPool,
          matchingTotal: 744,
          poolSize: 744,
          positions: ['DEF', 'FWD', 'MID', 'RUC'],
        }}
      />
    );

    expect(screen.getByText('Showing 1 of 744 free agents')).toBeInTheDocument();
    expect(screen.getByText('744')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'FWD' })).toBeInTheDocument();
  });
});
