import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ClubLogoRow } from '@/components/aflTradesHome/ClubLogoRow';
import { TradeTreeKey } from '@/components/aflTradeStory/TradeTreeKey';
import NineCategoryRankingsTable from '@/components/rankings/NineCategoryRankingsTable';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import Tooltip from '@/components/ui/Tooltip';

function ControlledPopover() {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger>Open menu</PopoverTrigger>
      <PopoverContent>
        <p>Popover body</p>
      </PopoverContent>
    </Popover>
  );
}

describe('Wave 7 inputs and accessibility', () => {
  it('returns focus to the trigger and prevents default when closing Popover with Escape', () => {
    const outerKeydown = vi.fn();
    window.addEventListener('keydown', outerKeydown);

    try {
      render(<ControlledPopover />);
      const trigger = screen.getByRole('button', { name: 'Open menu' });
      fireEvent.click(trigger);
      expect(screen.getByRole('dialog')).toBeInTheDocument();

      const escapeEvent = new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      });
      fireEvent(document, escapeEvent);

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(document.activeElement).toBe(trigger);
      expect(escapeEvent.defaultPrevented).toBe(true);
      expect(outerKeydown).not.toHaveBeenCalled();
    } finally {
      window.removeEventListener('keydown', outerKeydown);
    }
  });

  it('exposes aria-pressed on TradeTreeKey toggle buttons', () => {
    render(<TradeTreeKey kinds={['received', 'pick']} />);
    const receivedBtn = screen.getByRole('button', { name: /receiving club/i });
    expect(receivedBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(receivedBtn);
    expect(receivedBtn).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(receivedBtn);
    expect(receivedBtn).toHaveAttribute('aria-pressed', 'false');
  });

  it('hides ranking tier emoji from screen readers and provides sr-only tier labels', () => {
    render(
      <NineCategoryRankingsTable
        players={[
          {
            rank: 1,
            playerId: 'p1',
            playerName: 'Marcus Bontempelli',
            team: 'Western Bulldogs',
            position: 'MID',
            games: 20,
            overall: 2.4,
            categories: {
              goals: { perGame: 1.5, zScore: 2.2 },
              tackles: { perGame: 6.1, zScore: -1.5 },
              inside50s: { perGame: null, zScore: null },
              rebound50s: { perGame: null, zScore: null },
              contestedPossessions: { perGame: null, zScore: null },
              intercepts: { perGame: null, zScore: null },
              contestedMarks: { perGame: null, zScore: null },
              effectiveDisposals: { perGame: null, zScore: null },
              scoreInvolvements: { perGame: null, zScore: null },
            },
          },
        ]}
      />
    );

    const eliteText = screen.getByText('Elite');
    expect(eliteText).toHaveClass('sr-only');
    const poorText = screen.getByText('Poor');
    expect(poorText).toHaveClass('sr-only');
  });

  it('keeps club abbreviations visible at rest on ClubLogoRow', () => {
    render(<ClubLogoRow clubs={[{ clubId: 'collingwood', name: 'Collingwood' }]} />);
    const abbr = screen.getByText('COL');
    expect(abbr.className).not.toContain('[@media(hover:hover)]:opacity-0');
  });

  it('toggles hover tooltips on click/tap for touch users', () => {
    render(
      <Tooltip content="Statly Z measures value" trigger="hover">
        <button type="button" aria-label="About Statly Z">
          i
        </button>
      </Tooltip>
    );

    const trigger = screen.getByRole('button', { name: 'About Statly Z' });
    fireEvent.click(trigger);
    expect(screen.getByRole('tooltip')).toHaveTextContent('Statly Z measures value');

    fireEvent.click(trigger);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });
});
