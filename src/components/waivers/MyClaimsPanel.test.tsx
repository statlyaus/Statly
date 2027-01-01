import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { MyClaimsPanel } from './MyClaimsPanel';
import type { WaiverClaim } from './waiverHelpers';

const MONDAY = new Date('2026-12-27T19:00:00.000Z');
const TUESDAY = new Date('2026-12-28T19:00:00.000Z');

function claim(name: string, overrides: Partial<WaiverClaim> = {}): WaiverClaim {
  return {
    id: `claim-${name}`,
    playerId: `player-${name}`,
    playerName: name,
    playerPosition: 'MID',
    playerTeam: 'GWS',
    priority: 1,
    status: 'pending',
    submittedAt: new Date('2026-12-26T00:00:00.000Z'),
    settlesAt: MONDAY,
    userId: 'u-1',
    userName: 'You',
    ...overrides,
  };
}

const claims = [
  claim('Third', { priority: 3, settlesAt: TUESDAY }),
  claim('Won', { status: 'successful' }),
  claim('Second', { priority: 2 }),
  claim('First', { priority: 1 }),
];

const names = () =>
  screen
    .getAllByRole('link')
    .map((link) => link.textContent)
    .join(' ');

describe('My claims', () => {
  it('lists pending claims in the order the coach gave them, then the processed ones', () => {
    render(<MyClaimsPanel claims={claims} onUpdateClaims={vi.fn()} />);
    expect(names()).toBe('First Second Third Won');
  });

  it('sends the whole new order when a claim moves', async () => {
    const user = userEvent.setup();
    const onUpdateClaims = vi.fn().mockResolvedValue({ ok: true });
    render(<MyClaimsPanel claims={claims} onUpdateClaims={onUpdateClaims} />);

    expect(screen.getByRole('button', { name: 'Move First up in my claims' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Move Second up in my claims' }));

    expect(onUpdateClaims).toHaveBeenCalledWith({
      order: ['claim-Second', 'claim-First', 'claim-Third'],
    });
  });

  it('leaves the order of bids to the bids', () => {
    const bids = [claim('Low', { bidAmount: 5 }), claim('High', { bidAmount: 9, priority: 2 })];
    render(<MyClaimsPanel claims={bids} isFaab onUpdateClaims={vi.fn()} />);
    expect(names()).toBe('High Low');
    expect(screen.queryByRole('button', { name: /^Move/ })).toBeNull();
  });

  it('changes who a claim drops and says so', async () => {
    const user = userEvent.setup();
    const onUpdateClaims = vi.fn().mockResolvedValue({ ok: true });
    render(
      <MyClaimsPanel
        claims={[claim('First', { dropPlayerId: 'old' })]}
        rosterDropOptions={[
          { id: 'old', name: 'Old Drop' },
          { id: 'new', name: 'New Drop' },
        ]}
        onUpdateClaims={onUpdateClaims}
      />
    );

    await user.click(screen.getByRole('button', { name: 'Change who is dropped for First' }));
    const select = screen.getByRole('combobox', { name: 'Drop if you win First' });
    expect(select).toHaveFocus();
    expect(select).toHaveValue('old');
    await user.selectOptions(select, 'new');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(onUpdateClaims).toHaveBeenCalledWith({ claimId: 'claim-First', dropPlayerId: 'new' });
    expect(screen.getByRole('status')).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent(
      'New Drop will be dropped if you win First.'
    );
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('keeps the form open with the reason when a change is refused', async () => {
    const user = userEvent.setup();
    const onUpdateClaims = vi.fn().mockResolvedValue({ ok: false, error: 'Your roster is full.' });
    render(<MyClaimsPanel claims={[claim('First')]} onUpdateClaims={onUpdateClaims} />);

    await user.click(screen.getByRole('button', { name: 'Change who is dropped for First' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Your roster is full.');
    const row = screen.getByRole('listitem');
    expect(within(row).getByRole('combobox')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Keep as is' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Change who is dropped for First' })).toHaveFocus();
  });
});
