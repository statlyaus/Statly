import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import { DraftTradesExplorerFilters } from './DraftTradesExplorerFilters';
import type { DraftTradesExplorerState } from './useDraftTradesExplorerState';

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

it('shows the chosen club at once and swaps in the same button with its menu', async () => {
  const setClub = vi.fn();
  render(
    <DraftTradesExplorerFilters
      explorer={
        {
          year: 2025,
          yearOptions: [2025],
          queryInput: '',
          q: '',
          selectedType: '',
          selectedClub: 'carlton',
          selectedClubLabel: 'Carlton',
          clubOptions: [
            { slug: 'carlton', name: 'Carlton' },
            { slug: 'essendon', name: 'Essendon' },
          ],
          setClub,
        } as unknown as DraftTradesExplorerState
      }
    />
  );

  const first = screen.getByRole('button', { name: 'Club: Carlton' });
  const { className } = first;
  first.focus();
  await vi.waitFor(() =>
    expect(screen.getByRole('button', { name: 'Club: Carlton' })).toHaveAttribute(
      'aria-haspopup',
      'listbox'
    )
  );
  const loaded = screen.getByRole('button', { name: 'Club: Carlton' });
  expect(loaded.className).toBe(className);
  expect(loaded).toHaveFocus();

  const user = userEvent.setup();
  await user.click(loaded);
  await user.click(screen.getByRole('option', { name: /Essendon/ }));
  expect(setClub).toHaveBeenCalledWith('essendon');
});
