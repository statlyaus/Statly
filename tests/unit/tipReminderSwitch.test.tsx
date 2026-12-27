import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { setTipReminders } = vi.hoisted(() => ({ setTipReminders: vi.fn() }));
vi.mock('@/lib/tippingClient', () => ({ setTipReminders }));

import { TipReminderSwitch } from '@/components/tipping/sheet/TipReminderSwitch';

describe('tip reminder switch', () => {
  beforeEach(() => vi.clearAllMocks());

  it('saves as soon as it is ticked', async () => {
    setTipReminders.mockResolvedValue({ ok: true, data: { enabled: true } });
    render(<TipReminderSwitch initialOn={false} />);
    fireEvent.click(screen.getByRole('checkbox', { name: /Email me/ }));
    await waitFor(() => expect(setTipReminders).toHaveBeenCalledWith(true));
    expect(screen.getByRole('checkbox')).toBeChecked();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('goes back and links to the account when the address is not verified', async () => {
    setTipReminders.mockResolvedValue({
      ok: false,
      code: 'email-unverified',
      error: 'Verify your email address first.',
    });
    render(<TipReminderSwitch initialOn={false} />);
    fireEvent.click(screen.getByRole('checkbox'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Verify your email address first.');
    expect(screen.getByRole('checkbox')).not.toBeChecked();
    expect(screen.getByRole('link', { name: 'Open your account' })).toHaveAttribute(
      'href',
      '/account'
    );
  });
});
