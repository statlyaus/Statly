import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { fetchApi, push } = vi.hoisted(() => ({ fetchApi: vi.fn(), push: vi.fn() }));
vi.mock('@/lib/api', () => ({ fetchApi }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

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

  it('does not say nobody was found before the search has run', async () => {
    fetchApi.mockResolvedValue({ players: [] });
    render(<PlayerSearch />);
    searchFor('da');

    expect(screen.queryByText(/No players found/)).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Searching...');
    expect(fetchApi).not.toHaveBeenCalled();

    expect(await screen.findByText(/No players found/)).toBeInTheDocument();
  });

  it('keeps the last players on show until the next search starts', async () => {
    fetchApi.mockResolvedValueOnce({
      players: [{ id: 'p1', name: 'Nick Daicos', team: 'Collingwood', position: 'MID' }],
    });
    fetchApi.mockReturnValueOnce(new Promise(() => undefined));
    render(<PlayerSearch />);
    searchFor('dai');
    await screen.findByRole('option', { name: /Nick Daicos/ });

    searchFor('daic');
    expect(screen.getByRole('option', { name: /Nick Daicos/ })).toBeInTheDocument();

    expect(await screen.findByText('Searching...')).toBeInTheDocument();
    expect(screen.queryByRole('option')).not.toBeInTheDocument();
  });

  it('drops an old failure as soon as the same search runs again', async () => {
    fetchApi.mockRejectedValueOnce(new Error('500'));
    fetchApi.mockReturnValue(new Promise(() => undefined));
    render(<PlayerSearch />);
    searchFor('pat');
    await screen.findByRole('alert');

    searchFor('patr');
    await waitFor(() => expect(fetchApi).toHaveBeenCalledTimes(2));
    searchFor('pat');
    await waitFor(() => expect(fetchApi).toHaveBeenCalledTimes(3));

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Searching...');
  });
});

describe('PlayerSearch when Enter is pressed', () => {
  const box = () => screen.getByRole('combobox', { name: 'Search players' });

  beforeEach(() => {
    fetchApi.mockReset();
    push.mockReset();
  });

  it('opens the Players page on the same words while the answer is still coming', () => {
    fetchApi.mockReturnValue(new Promise(() => undefined));
    render(<PlayerSearch />);
    searchFor("O'Brien ");
    fireEvent.keyDown(box(), { key: 'Enter' });

    expect(push).toHaveBeenCalledExactlyOnceWith("/players?q=O'Brien");
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('opens the first player once the answer to these words is in', async () => {
    fetchApi.mockResolvedValue({
      players: [{ id: 'p1', name: 'Nick Daicos', team: 'Collingwood', position: 'MID' }],
    });
    render(<PlayerSearch />);
    searchFor('dai');
    await screen.findByRole('option', { name: /Nick Daicos/ });
    fireEvent.keyDown(box(), { key: 'Enter' });

    expect(push).toHaveBeenCalledExactlyOnceWith('/players/p1');
  });

  it('never opens a player left over from an earlier search', async () => {
    fetchApi.mockResolvedValue({
      players: [{ id: 'p1', name: 'Nick Daicos', team: 'Collingwood', position: 'MID' }],
    });
    render(<PlayerSearch />);
    searchFor('dai');
    await screen.findByRole('option', { name: /Nick Daicos/ });
    searchFor('petracca');
    fireEvent.keyDown(box(), { key: 'Enter' });

    expect(push).toHaveBeenCalledExactlyOnceWith('/players?q=petracca');
  });
});
