import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { QueueBulkImportModal } from '@/components/draft/QueueBulkImportModal';
import type { DraftPlayer } from '@/types/draft';

const players = [
  { id: 'p1', name: 'Nick Daicos' },
  { id: 'p2', name: 'Josh Daicos' },
] as DraftPlayer[];

describe('QueueBulkImportModal', () => {
  it('opens outside the side rail and queues the rows of an exported CSV', async () => {
    const onCommitQueue = vi.fn(async () => {});
    const { container } = render(
      <QueueBulkImportModal
        isOpen
        onClose={() => {}}
        availablePlayers={players}
        currentQueue={[]}
        onCommitQueue={onCommitQueue}
      />
    );
    // The rail is its own stacking context, so a dialog left inside it sits under the player table.
    expect(container).toBeEmptyDOMElement();

    await userEvent.click(screen.getByLabelText('Ranked player list'));
    await userEvent.paste(
      'Player,Club,Position\nNick Daicos,Collingwood,MID\nJosh Daicos,Collingwood,DEF'
    );
    await userEvent.click(screen.getByRole('button', { name: 'Replace queue (2)' }));

    await waitFor(() => expect(onCommitQueue).toHaveBeenCalledWith(['p1', 'p2']));
  });
});
