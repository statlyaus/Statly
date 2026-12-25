import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { FormEvent } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  gif: {
    id: 'xT9IgG50Fb7Mi0prBC',
    title: 'celebration',
    analytics_response_payload: 'analytics-payload',
    images: {
      fixed_width: {
        url: 'https://media.giphy.com/celebration.gif',
        width: '200',
        height: '150',
      },
    },
  },
  search: vi.fn(),
  trending: vi.fn(),
  gifById: vi.fn(),
  pingback: vi.fn(),
}));

vi.mock('@giphy/js-fetch-api', () => ({
  GiphyFetch: class MockGiphyFetch {
    search = mocks.search;
    trending = mocks.trending;
    gif = mocks.gifById;
  },
}));

vi.mock('@giphy/js-analytics', () => ({
  pingback: mocks.pingback,
}));

import GiphyPicker from './GiphyPicker';

describe('GiphyPicker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.search.mockResolvedValue({ data: [mocks.gif] });
    mocks.trending.mockResolvedValue({ data: [mocks.gif] });
  });

  it('searches G-rated GIFs, sends a selection, and registers sent analytics', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn().mockResolvedValue(undefined);
    render(<GiphyPicker apiKey="test-web-key" onSelect={onSelect} />);

    const trigger = screen.getByRole('button', { name: 'Add a GIF' });
    await user.click(trigger);
    expect(screen.getByRole('dialog', { name: 'Choose a GIF' })).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Powered by GIPHY (opens in a new tab)' })
    ).toBeInTheDocument();

    await user.type(screen.getByRole('searchbox', { name: 'Search GIPHY' }), 'celebration');
    await user.click(screen.getByRole('button', { name: 'Search GIFs' }));

    await waitFor(() =>
      expect(mocks.search).toHaveBeenCalledWith('celebration', {
        offset: 0,
        limit: 20,
        rating: 'g',
        type: 'gifs',
      })
    );

    await user.click(await screen.findByRole('button', { name: 'Choose celebration' }));
    await waitFor(() =>
      expect(onSelect).toHaveBeenCalledWith(
        {
          provider: 'giphy',
          id: 'xT9IgG50Fb7Mi0prBC',
        },
        expect.stringMatching(/^chat-gif:/)
      )
    );
    expect(mocks.pingback).toHaveBeenCalledWith({
      analyticsResponsePayload: 'analytics-payload',
      actionType: 'SENT',
    });
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(screen.queryByRole('dialog', { name: 'Choose a GIF' })).not.toBeInTheDocument();
  });

  it('searches by button or Enter without submitting a host message form', async () => {
    const user = userEvent.setup();
    const onHostSubmit = vi.fn((event: FormEvent<HTMLFormElement>) => event.preventDefault());
    const { container } = render(
      <form aria-label="Message composer" onSubmit={onHostSubmit}>
        <textarea aria-label="Message draft" defaultValue="Keep this draft unsent" />
        <GiphyPicker apiKey="test-web-key" onSelect={vi.fn().mockResolvedValue(undefined)} />
        <button type="submit">Send message</button>
      </form>
    );

    await user.click(screen.getByRole('button', { name: 'Add a GIF' }));
    const search = screen.getByRole('searchbox', { name: 'Search GIPHY' });
    const searchRegion = screen.getByRole('search');

    expect(searchRegion.tagName).toBe('DIV');
    expect(container.querySelector('form form')).not.toBeInTheDocument();

    await user.type(search, 'celebration');
    await user.click(screen.getByRole('button', { name: 'Search GIFs' }));
    await waitFor(() =>
      expect(mocks.search).toHaveBeenCalledWith('celebration', expect.anything())
    );
    expect(onHostSubmit).not.toHaveBeenCalled();

    await user.clear(search);
    await user.type(search, 'victory{Enter}');
    await waitFor(() => expect(mocks.search).toHaveBeenCalledWith('victory', expect.anything()));
    expect(onHostSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole('textbox', { name: 'Message draft' })).toHaveValue(
      'Keep this draft unsent'
    );
  });

  it('stays hidden when the chat-specific Web SDK key is not configured', () => {
    const { container } = render(<GiphyPicker apiKey="" onSelect={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('says GIPHY is unavailable instead of claiming there are no GIFs', async () => {
    mocks.trending.mockRejectedValue(new Error('429'));
    render(<GiphyPicker apiKey="test-web-key" onSelect={vi.fn()} />);

    await userEvent.setup().click(screen.getByRole('button', { name: 'Add a GIF' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('GIPHY is unavailable right now.');
    expect(screen.queryByText('No GIFs found')).not.toBeInTheDocument();
  });

  it('uses an icon-sized trigger in a compact composer', () => {
    render(<GiphyPicker apiKey="test-web-key" compact onSelect={vi.fn()} />);

    expect(screen.getByRole('button', { name: 'Add a GIF' })).toHaveClass(
      'size-11',
      'rounded-cut',
      'text-muted-foreground',
      'hover:bg-secondary'
    );
  });

  it('loads another page of GIF results without duplicating the first page', async () => {
    const user = userEvent.setup();
    const firstPage = Array.from({ length: 20 }, (_, index) => ({
      ...mocks.gif,
      id: `gif-${index}`,
      title: `Result ${index + 1}`,
    }));
    const nextGif = { ...mocks.gif, id: 'gif-20', title: 'More celebration' };
    mocks.trending
      .mockResolvedValueOnce({ data: firstPage })
      .mockResolvedValueOnce({ data: [nextGif] });

    render(<GiphyPicker apiKey="test-web-key" onSelect={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Add a GIF' }));
    await user.click(await screen.findByRole('button', { name: 'Load more GIFs' }));

    await waitFor(() =>
      expect(mocks.trending).toHaveBeenLastCalledWith({
        offset: 20,
        limit: 20,
        rating: 'g',
        type: 'gifs',
      })
    );
    expect(
      await screen.findByRole('button', { name: 'Choose More celebration' })
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Choose Result 1' })).toHaveLength(1);
  });

  it('ignores load-more results from a previous search generation', async () => {
    const user = userEvent.setup();
    const firstPage = Array.from({ length: 20 }, (_, index) => ({
      ...mocks.gif,
      id: `trending-${index}`,
      title: `Trending ${index + 1}`,
    }));
    const staleGif = { ...mocks.gif, id: 'stale-gif', title: 'Stale result' };
    const currentGif = { ...mocks.gif, id: 'current-gif', title: 'Current result' };
    let resolveStalePage!: (value: { data: Array<typeof staleGif> }) => void;
    mocks.trending.mockResolvedValueOnce({ data: firstPage }).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveStalePage = resolve;
        })
    );
    mocks.search.mockResolvedValueOnce({ data: [currentGif] });

    render(<GiphyPicker apiKey="test-web-key" onSelect={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Add a GIF' }));
    await user.click(await screen.findByRole('button', { name: 'Load more GIFs' }));

    await user.type(screen.getByRole('searchbox', { name: 'Search GIPHY' }), 'current');
    await user.click(screen.getByRole('button', { name: 'Search GIFs' }));
    expect(
      await screen.findByRole('button', { name: 'Choose Current result' })
    ).toBeInTheDocument();

    await act(async () => {
      resolveStalePage({ data: [staleGif] });
      await Promise.resolve();
    });

    expect(screen.queryByRole('button', { name: 'Choose Stale result' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Choose Current result' })).toBeInTheDocument();
  });

  it('reuses the same idempotency key when a failed GIF selection is retried', async () => {
    const user = userEvent.setup();
    const onSelect = vi
      .fn()
      .mockRejectedValueOnce(new Error('Temporary failure'))
      .mockResolvedValueOnce(undefined);
    render(<GiphyPicker apiKey="test-web-key" onSelect={onSelect} />);

    await user.click(screen.getByRole('button', { name: 'Add a GIF' }));
    const choice = await screen.findByRole('button', { name: 'Choose celebration' });
    await user.click(choice);

    expect(await screen.findByRole('alert')).toHaveTextContent('GIF not sent. Try again.');

    await user.click(choice);
    await waitFor(() => expect(onSelect).toHaveBeenCalledTimes(2));

    const firstAttemptKey = onSelect.mock.calls[0]?.[1];
    const retryAttemptKey = onSelect.mock.calls[1]?.[1];
    expect(firstAttemptKey).toMatch(/^chat-gif:/);
    expect(retryAttemptKey).toBe(firstAttemptKey);
  });

  it('debounces typing into search and clears a non-empty search on Escape before closing', async () => {
    const user = userEvent.setup();
    render(<GiphyPicker apiKey="test-web-key" onSelect={vi.fn().mockResolvedValue(undefined)} />);

    await user.click(screen.getByRole('button', { name: 'Add a GIF' }));
    const search = screen.getByRole('searchbox', { name: 'Search GIPHY' });

    await user.type(search, 'mark');
    await waitFor(
      () =>
        expect(mocks.search).toHaveBeenCalledWith('mark', {
          offset: 0,
          limit: 20,
          rating: 'g',
          type: 'gifs',
        }),
      { timeout: 1500 }
    );

    // First Escape clears the query and keeps the picker open.
    await user.keyboard('{Escape}');
    expect(search).toHaveValue('');
    expect(screen.getByRole('dialog', { name: 'Choose a GIF' })).toBeInTheDocument();

    // Second Escape (now empty) closes the picker.
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Choose a GIF' })).not.toBeInTheDocument();
  });
});
