import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import DraftQueue from '@/components/draft/DraftQueue';
import type { DraftPlayer } from '@/types/draft';

const knownPlayer: DraftPlayer = {
  id: 'player-known',
  name: 'Known Player',
  position: 'MID',
  club: 'Carlton',
  isAvailable: true,
};

const availablePlayer: DraftPlayer = {
  id: 'player-available',
  name: 'Available Player',
  position: 'FWD',
  club: 'Sydney',
  isAvailable: true,
};

const secondPlayer: DraftPlayer = {
  id: 'player-second',
  name: 'Second Player',
  position: 'DEF',
  club: 'Geelong',
  isAvailable: true,
};

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));

// @hello-pangea/dnd's keyboard sensor: space picks up, arrows move, space drops.
async function pressOnHandle(handle: HTMLElement, key: ' ' | 'ArrowDown' | 'ArrowUp') {
  const code = key === ' ' ? 'Space' : key;
  const keyCode = key === ' ' ? 32 : key === 'ArrowDown' ? 40 : 38;
  fireEvent.keyDown(handle, { key, code, keyCode });
  await settle();
}

function dragAnnouncement() {
  return document.querySelector('[id^="rfd-announcement"]')?.textContent ?? '';
}

function queuedNames() {
  return within(screen.getByRole('list', { name: 'Queued players' }))
    .getAllByRole('heading', { level: 3 })
    .map((heading) => heading.textContent);
}

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });

  return { promise, resolve, reject };
}

describe('DraftQueue component', () => {
  it('shows the first entry when a player id is listed twice', () => {
    render(
      <DraftQueue
        queue={[knownPlayer.id]}
        availablePlayers={[knownPlayer, { ...knownPlayer, name: 'Later Copy' }]}
        onQueueUpdate={vi.fn()}
        isLoading={false}
        showAvailableList={false}
      />
    );

    expect(queuedNames()).toEqual(['Known Player']);
    expect(screen.queryByRole('region', { name: 'Add to queue' })).not.toBeInTheDocument();
  });

  it('preserves canonical queue ids, counts, and indices while player details hydrate', () => {
    render(
      <DraftQueue
        queue={['player-ghost', knownPlayer.id]}
        availablePlayers={[knownPlayer, availablePlayer]}
        onQueueUpdate={vi.fn()}
        isLoading={false}
      />
    );

    expect(screen.getByText('2 queued')).toBeInTheDocument();

    const queuedPlayers = screen.getByRole('list', { name: 'Queued players' });
    const queueItems = within(queuedPlayers).getAllByRole('listitem');

    expect(queueItems).toHaveLength(2);
    expect(queueItems[0]).toHaveTextContent('1');
    expect(queueItems[0]).toHaveTextContent('Queued player');
    expect(queueItems[0]).toHaveTextContent('Player details loading');
    expect(queueItems[1]).toHaveTextContent('2');
    expect(queueItems[1]).toHaveTextContent('Known Player');

    const availableSection = screen.getByRole('region', { name: 'Add to queue' });
    expect(within(availableSection).queryByText('Known Player')).not.toBeInTheDocument();
    expect(within(availableSection).getByText('Available Player')).toBeInTheDocument();
  });

  it('marks queue surfaces busy and disables mutation controls until an add is persisted', async () => {
    const user = userEvent.setup();
    const deferred = createDeferred<void>();
    const onQueueUpdate = vi.fn(() => deferred.promise);

    render(
      <DraftQueue
        queue={[knownPlayer.id]}
        availablePlayers={[knownPlayer, availablePlayer]}
        onQueueUpdate={onQueueUpdate}
        isLoading={false}
      />
    );

    await user.click(screen.getByRole('button', { name: 'Add Available Player to queue' }));

    expect(onQueueUpdate).toHaveBeenCalledWith([knownPlayer.id, availablePlayer.id]);
    expect(screen.getByRole('region', { name: 'Draft queue' })).toHaveAttribute(
      'aria-busy',
      'true'
    );
    expect(screen.getByRole('region', { name: 'Add to queue' })).toHaveAttribute(
      'aria-busy',
      'true'
    );
    expect(screen.getByText('Saving queue…')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit draft queue' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Clear draft queue' })).toBeDisabled();
    // The player being added shows in the queue while the save is in flight.
    expect(queuedNames()).toEqual(['Known Player', 'Available Player']);
    expect(
      screen.queryByRole('button', { name: 'Add Available Player to queue' })
    ).not.toBeInTheDocument();

    deferred.resolve();

    await waitFor(() =>
      expect(screen.getByRole('region', { name: 'Draft queue' })).toHaveAttribute(
        'aria-busy',
        'false'
      )
    );
    expect(screen.getByRole('button', { name: 'Add Available Player to queue' })).toBeEnabled();
  });

  it('recovers its controls when the room-level queue callback rejects', async () => {
    const user = userEvent.setup();
    const onQueueUpdate = vi.fn().mockRejectedValue(new Error('Queue request failed'));

    render(
      <DraftQueue
        queue={[knownPlayer.id]}
        availablePlayers={[knownPlayer, availablePlayer]}
        onQueueUpdate={onQueueUpdate}
        isLoading={false}
      />
    );

    await user.click(screen.getByRole('button', { name: 'Add Available Player to queue' }));

    expect(onQueueUpdate).toHaveBeenCalledWith([knownPlayer.id, availablePlayer.id]);
    await waitFor(() =>
      expect(screen.getByRole('region', { name: 'Draft queue' })).toHaveAttribute(
        'aria-busy',
        'false'
      )
    );
    expect(screen.getByRole('button', { name: 'Add Available Player to queue' })).toBeEnabled();
    expect(screen.getByText('1 queued')).toBeInTheDocument();
  });

  it('keeps clear pending until the confirmed queue mutation settles', async () => {
    const user = userEvent.setup();
    const deferred = createDeferred<void>();
    const onQueueUpdate = vi.fn(() => deferred.promise);

    render(
      <DraftQueue
        queue={[knownPlayer.id]}
        availablePlayers={[knownPlayer]}
        onQueueUpdate={onQueueUpdate}
        isLoading={false}
      />
    );

    await user.click(screen.getByRole('button', { name: 'Clear draft queue' }));
    await user.click(screen.getByRole('button', { name: 'Clear queue' }));

    await waitFor(() => expect(onQueueUpdate).toHaveBeenCalledWith([]));
    expect(screen.getByRole('region', { name: 'Draft queue' })).toHaveAttribute(
      'aria-busy',
      'true'
    );
    expect(screen.getByRole('button', { name: 'Clear draft queue' })).toBeDisabled();

    await act(async () => {
      deferred.resolve();
      await Promise.resolve();
    });

    await waitFor(() =>
      expect(screen.getByRole('region', { name: 'Draft queue' })).toHaveAttribute(
        'aria-busy',
        'false'
      )
    );
  });
  it('gives the queue controls a 44px touch target', async () => {
    const user = userEvent.setup();
    render(
      <DraftQueue
        queue={[knownPlayer.id]}
        availablePlayers={[knownPlayer, availablePlayer]}
        onQueueUpdate={vi.fn()}
        isLoading={false}
      />
    );

    await user.click(screen.getByRole('button', { name: 'Edit draft queue' }));
    const controls = [
      screen.getByRole('button', { name: 'Reorder Known Player' }),
      screen.getByRole('button', { name: 'Move Known Player up in queue' }),
      screen.getByRole('button', { name: 'Move Known Player down in queue' }),
      screen.getByRole('button', { name: 'Finish editing draft queue' }),
      screen.getByRole('button', { name: 'Clear draft queue' }),
      screen.getByRole('button', { name: 'Remove Known Player from queue' }),
      within(screen.getByRole('region', { name: 'Add to queue' })).getByRole('button', {
        name: 'Add Available Player to queue',
      }),
    ];
    for (const control of controls) {
      expect(control.className).toMatch(/(^|\s)(min-h-11|size-11)(\s|$)/);
    }
  });

  it('reorders by dragging the handle without entering edit mode', async () => {
    const onQueueUpdate = vi.fn().mockResolvedValue(undefined);
    render(
      <DraftQueue
        queue={[knownPlayer.id, secondPlayer.id]}
        availablePlayers={[knownPlayer, secondPlayer]}
        onQueueUpdate={onQueueUpdate}
        isLoading={false}
      />
    );

    const handle = screen.getByRole('button', { name: 'Reorder Known Player' });
    handle.focus();
    await pressOnHandle(handle, ' ');
    expect(dragAnnouncement()).toBe('Picked up Known Player, position 1 of 2.');
    await pressOnHandle(handle, 'ArrowDown');
    expect(dragAnnouncement()).toBe('Known Player, position 2 of 2.');
    await pressOnHandle(handle, ' ');

    await waitFor(() =>
      expect(onQueueUpdate).toHaveBeenCalledWith([secondPlayer.id, knownPlayer.id])
    );
    expect(dragAnnouncement()).toBe('Moved Known Player to position 2 of 2.');
  });

  it('keeps the dropped order on screen while the save is in flight and reverts if it fails', async () => {
    const deferred = createDeferred<void>();
    const onQueueUpdate = vi.fn(() => deferred.promise);
    render(
      <DraftQueue
        queue={[knownPlayer.id, secondPlayer.id]}
        availablePlayers={[knownPlayer, secondPlayer]}
        onQueueUpdate={onQueueUpdate}
        isLoading={false}
      />
    );

    const handle = screen.getByRole('button', { name: 'Reorder Known Player' });
    handle.focus();
    await pressOnHandle(handle, ' ');
    await pressOnHandle(handle, 'ArrowDown');
    await pressOnHandle(handle, ' ');

    await waitFor(() => expect(onQueueUpdate).toHaveBeenCalled());
    expect(queuedNames()).toEqual(['Second Player', 'Known Player']);

    await act(async () => {
      deferred.reject(new Error('Queue request failed'));
      await Promise.resolve();
    });

    await waitFor(() => expect(queuedNames()).toEqual(['Known Player', 'Second Player']));
  });

  it('does not save a player dropped where it started', async () => {
    const onQueueUpdate = vi.fn().mockResolvedValue(undefined);
    render(
      <DraftQueue
        queue={[knownPlayer.id, secondPlayer.id]}
        availablePlayers={[knownPlayer, secondPlayer]}
        onQueueUpdate={onQueueUpdate}
        isLoading={false}
      />
    );

    const handle = screen.getByRole('button', { name: 'Reorder Known Player' });
    handle.focus();
    await pressOnHandle(handle, ' ');
    await pressOnHandle(handle, ' ');

    await waitFor(() => expect(dragAnnouncement()).toBe('Known Player stays at position 1.'));
    expect(onQueueUpdate).not.toHaveBeenCalled();
  });

  it('keeps the handle focusable while saving and refuses a drop until the save lands', async () => {
    const user = userEvent.setup();
    const deferred = createDeferred<void>();
    const onQueueUpdate = vi.fn(() => deferred.promise);
    render(
      <DraftQueue
        queue={[knownPlayer.id, secondPlayer.id]}
        availablePlayers={[knownPlayer, secondPlayer, availablePlayer]}
        onQueueUpdate={onQueueUpdate}
        isLoading={false}
      />
    );

    await user.click(screen.getByRole('button', { name: 'Add Available Player to queue' }));
    expect(onQueueUpdate).toHaveBeenCalledTimes(1);

    const handle = screen.getByRole('button', { name: 'Reorder Known Player' });
    expect(handle).toHaveAttribute('tabindex', '0');
    handle.focus();
    await pressOnHandle(handle, ' ');
    await pressOnHandle(handle, 'ArrowDown');
    await pressOnHandle(handle, ' ');

    await waitFor(() =>
      expect(dragAnnouncement()).toBe('Still saving. Known Player stays at position 1.')
    );
    expect(onQueueUpdate).toHaveBeenCalledTimes(1);
  });

  it('offers move buttons as the way to reorder without dragging, and keeps focus on the moved row', async () => {
    const user = userEvent.setup();
    const deferred = createDeferred<void>();
    const onQueueUpdate = vi.fn(() => deferred.promise);
    render(
      <DraftQueue
        queue={[knownPlayer.id, secondPlayer.id]}
        availablePlayers={[knownPlayer, secondPlayer]}
        onQueueUpdate={onQueueUpdate}
        isLoading={false}
      />
    );

    await user.click(screen.getByRole('button', { name: 'Edit draft queue' }));
    expect(screen.getByRole('button', { name: 'Move Known Player up in queue' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Move Known Player down in queue' }));

    expect(onQueueUpdate).toHaveBeenCalledWith([secondPlayer.id, knownPlayer.id]);
    expect(queuedNames()).toEqual(['Second Player', 'Known Player']);
    // Known Player is now last, so "down" is disabled and focus moves to "up" on the same row.
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Move Known Player up in queue' })).toHaveFocus()
    );
    // While the save is in flight the move buttons ignore presses instead of dropping focus.
    expect(screen.getByRole('button', { name: 'Move Known Player up in queue' })).toHaveAttribute(
      'aria-disabled',
      'true'
    );
    await user.click(screen.getByRole('button', { name: 'Move Known Player up in queue' }));
    expect(onQueueUpdate).toHaveBeenCalledTimes(1);

    await act(async () => {
      deferred.resolve();
      await Promise.resolve();
    });
  });

  it('keeps the row itself out of the tab order so its buttons are not nested in a button', async () => {
    const user = userEvent.setup();
    render(
      <DraftQueue
        queue={[knownPlayer.id]}
        availablePlayers={[knownPlayer]}
        onQueueUpdate={vi.fn()}
        isLoading={false}
      />
    );

    await user.click(screen.getByRole('button', { name: 'Edit draft queue' }));
    const row = within(screen.getByRole('list', { name: 'Queued players' })).getByRole('listitem');
    expect(row).not.toHaveAttribute('role');
    expect(row).not.toHaveAttribute('tabindex');
  });

  it('surfaces position changes and opens player research when a queued player name is selected', async () => {
    const user = userEvent.setup();
    const onInspectPlayer = vi.fn();
    const onToggleCompare = vi.fn();
    const changedPlayer: DraftPlayer = {
      ...knownPlayer,
      club: 'Collingwood',
      position: 'DEF/MID',
      previousPosition: 'MID',
      statsSeason: 2026,
      recentSeasons: [
        {
          season: 2026,
          club: 'Collingwood',
          gamesPlayed: 10,
          stats: {},
          seasonTotals: {},
          statlyZScore: 1,
          statlyZBreakdown: [],
          statlyZMissingCategories: [],
        },
        {
          season: 2025,
          club: 'Port Adelaide',
          gamesPlayed: 21,
          stats: {},
          seasonTotals: {},
          statlyZScore: 1,
          statlyZBreakdown: [],
          statlyZMissingCategories: [],
        },
      ],
    };

    render(
      <DraftQueue
        queue={[changedPlayer.id]}
        availablePlayers={[changedPlayer]}
        onQueueUpdate={vi.fn()}
        isLoading={false}
        onInspectPlayer={onInspectPlayer}
        onToggleCompare={onToggleCompare}
      />
    );

    expect(screen.getByText('Was MID')).toBeInTheDocument();
    expect(screen.getByText('Ex-PA')).toBeInTheDocument();
    expect(queuedNames()).toEqual(['Known Player']);
    await user.click(screen.getByRole('button', { name: 'Known Player, view multi-year stats' }));
    expect(onInspectPlayer).toHaveBeenCalledWith('player-known');

    await user.click(screen.getByRole('button', { name: 'Pin Known Player to comparison' }));
    expect(onToggleCompare).toHaveBeenCalledWith('player-known');
  });

  it('displays club bye rounds, injury diagnosis, and a 3+ mid-season bye-stack warning', () => {
    const r13Players: DraftPlayer[] = [
      {
        ...knownPlayer,
        id: 'p1',
        name: 'Nick Daicos',
        club: 'Collingwood',
        byeRounds: [3, 13],
      },
      {
        ...knownPlayer,
        id: 'p2',
        name: 'Dan Houston',
        club: 'Collingwood',
        byeRounds: [13],
        injuryStatus: 'injured',
        injuryDetail: 'Hamstring',
        injuryReturn: '2-3 weeks',
      },
      {
        ...knownPlayer,
        id: 'p3',
        name: 'Isaac Heeney',
        club: 'Sydney',
        byeRounds: [13],
      },
    ];

    render(
      <DraftQueue
        queue={['p1', 'p2', 'p3']}
        availablePlayers={r13Players}
        onQueueUpdate={vi.fn()}
        isLoading={false}
      />
    );

    expect(queuedNames()).toEqual(['Nick Daicos', 'Dan Houston', 'Isaac Heeney']);
    expect(screen.getAllByText('Bye R13').length).toBeGreaterThanOrEqual(3);
    expect(screen.getByText('Injured: Hamstring (2-3 weeks)')).toBeInTheDocument();
    expect(screen.getByText(/3 queued players share the R13 bye/i)).toBeInTheDocument();
  });

  it('bulk-imports a pasted custom ranking list into the draft queue', async () => {
    const user = userEvent.setup();
    const onQueueUpdate = vi.fn().mockResolvedValue(undefined);
    const pool: DraftPlayer[] = [
      { ...knownPlayer, id: 'p-daicos', name: 'Nick Daicos', club: 'Collingwood' },
      { ...knownPlayer, id: 'p-bont', name: 'Marcus Bontempelli', club: 'Western Bulldogs' },
      { ...knownPlayer, id: 'p-gawn', name: 'Max Gawn', club: 'Melbourne' },
    ];

    render(
      <DraftQueue
        queue={['p-gawn']}
        availablePlayers={pool}
        onQueueUpdate={onQueueUpdate}
        isLoading={false}
      />
    );

    await user.click(screen.getByRole('button', { name: 'Import custom rankings to draft queue' }));
    const dialog = screen.getByRole('dialog', { name: 'Import custom rankings to queue' });
    const textarea = within(dialog).getByLabelText('Ranked player list');
    await user.type(
      textarea,
      '1. Nick Daicos (COL)\n2. Marcus Bontempelli - WB\n3. Mystery Rookie'
    );

    expect(within(dialog).getByText('2 matched')).toBeInTheDocument();
    expect(within(dialog).getByText('1 unmatched')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Replace queue (2)' }));

    await waitFor(() => {
      expect(onQueueUpdate).toHaveBeenCalledWith(['p-daicos', 'p-bont']);
    });
  });

  it('keeps the bulk-import modal open with pasted text and error alert when saving fails', async () => {
    const user = userEvent.setup();
    const onQueueUpdate = vi.fn().mockResolvedValue(false);
    const pool: DraftPlayer[] = [
      { ...knownPlayer, id: 'p-daicos', name: 'Nick Daicos', club: 'Collingwood' },
    ];

    render(
      <DraftQueue
        queue={[]}
        availablePlayers={pool}
        onQueueUpdate={onQueueUpdate}
        isLoading={false}
      />
    );

    await user.click(screen.getByRole('button', { name: 'Import custom rankings to draft queue' }));
    const dialog = screen.getByRole('dialog', { name: 'Import custom rankings to queue' });
    const textarea = within(dialog).getByLabelText('Ranked player list');
    await user.type(textarea, '1. Nick Daicos');

    await user.click(within(dialog).getByRole('button', { name: 'Replace queue (1)' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/could not be saved/i);
    expect(textarea).toHaveValue('1. Nick Daicos');
  });
});
