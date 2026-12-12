import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { WaiverClaimForm } from '@/components/waivers/WaiverClaimForm';
import type { PlayerOption } from '@/components/waivers/waiverHelpers';

function renderForm() {
  const onBidChange = vi.fn();
  render(
    <WaiverClaimForm
      player={{ id: 'p1', name: 'Sam Walsh' } as PlayerOption}
      bidAmount={1}
      dropPlayerId=""
      minimumBid={1}
      rosterDropOptions={[]}
      submitting={false}
      submitError={null}
      bidBlockedReason={null}
      onSelectPlayer={vi.fn()}
      onBidChange={onBidChange}
      onDropChange={vi.fn()}
      onSubmitClaim={vi.fn()}
    />
  );
  return { onBidChange, bid: screen.getByLabelText('FAAB bid') };
}

describe('waiver bid entry', () => {
  it('lets the box be cleared to type a new bid instead of snapping back to the minimum', () => {
    const { onBidChange, bid } = renderForm();

    fireEvent.change(bid, { target: { value: '' } });
    expect(bid).toHaveValue(null);
    expect(bid).toHaveAccessibleDescription('Enter a bid of at least 1.');
    expect(screen.getByRole('button', { name: 'Submit claim for Sam Walsh' })).toBeDisabled();

    fireEvent.change(bid, { target: { value: '25' } });
    expect(onBidChange).toHaveBeenLastCalledWith(25);
    expect(bid).not.toHaveAttribute('aria-invalid');
    expect(screen.getByRole('button', { name: 'Submit claim for Sam Walsh' })).toBeEnabled();
  });

  it('says a bid below the minimum is too low rather than changing it', () => {
    const { onBidChange, bid } = renderForm();

    fireEvent.change(bid, { target: { value: '0' } });
    expect(bid).toHaveValue(0);
    expect(bid).toHaveAttribute('aria-invalid', 'true');
    expect(bid).toHaveAccessibleDescription('The lowest bid is 1.');
    expect(onBidChange).not.toHaveBeenCalled();

    fireEvent.change(bid, { target: { value: '-5' } });
    expect(bid).toHaveAccessibleDescription('The lowest bid is 1.');
  });
});
