import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { fetchApi } = vi.hoisted(() => ({ fetchApi: vi.fn() }));
vi.mock('@/lib/api', () => ({ fetchApi }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

import PlayerSearch from '@/components/players/PlayerSearch';

function searchFor(text: string) {
  fireEvent.change(screen.getByRole('combobox', { name: 'Search players' }), {
    target: { value: text },
  });
}

describe('PlayerSearch when the search fails', () => {
  beforeEach(() => {
    fetchApi.mockReset();
  });

  it('says the search failed instead of that there are no players', async () => {
    fetchApi.mockRejectedValue(new Error('500'));
    render(<PlayerSearch />);
    searchFor('daicos');

    expect(await screen.findByRole('alert')).toHaveTextContent('Search is not working right now.');
    expect(screen.queryByText(/No players found/)).not.toBeInTheDocument();
  });

  it('still says when a working search finds nobody', async () => {
    fetchApi.mockResolvedValue({ players: [] });
    render(<PlayerSearch />);
    searchFor('zzzz');

    expect(await screen.findByText(/No players found/)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
