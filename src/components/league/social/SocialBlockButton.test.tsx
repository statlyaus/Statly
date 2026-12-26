import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import SocialBlockButton from './SocialBlockButton';

const coach = {
  userId: 'user-2',
  memberId: 'member-2',
  displayName: 'Alex Coach',
  teamName: 'Magpies',
};

describe('SocialBlockButton', () => {
  it('blocks only once the coach has confirmed', async () => {
    const user = userEvent.setup();
    const onBlock = vi.fn().mockResolvedValue(undefined);
    render(<SocialBlockButton coach={coach} onBlock={onBlock} />);

    await user.click(screen.getByRole('button', { name: 'Block Magpies' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Block Magpies?' });
    expect(dialog).toHaveTextContent('They are not told.');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(onBlock).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Block Magpies' }));
    await user.click(screen.getByRole('button', { name: 'Block coach' }));
    expect(onBlock).toHaveBeenCalledWith(coach);
  });

  it('says the coach was not blocked when the request fails', async () => {
    const user = userEvent.setup();
    const onBlock = vi.fn().mockRejectedValue(new Error('Check your connection and try again.'));
    render(<SocialBlockButton coach={coach} onBlock={onBlock} />);

    await user.click(screen.getByRole('button', { name: 'Block Magpies' }));
    await user.click(screen.getByRole('button', { name: 'Block coach' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Magpies was not blocked. Check your connection and try again.'
    );
    expect(screen.getByRole('button', { name: 'Block Magpies' })).toBeEnabled();
  });

  it('offers nothing for a coach whose team has gone', () => {
    const { container } = render(
      <SocialBlockButton coach={{ ...coach, memberId: undefined }} onBlock={vi.fn()} />
    );
    expect(container).toBeEmptyDOMElement();
  });
});
