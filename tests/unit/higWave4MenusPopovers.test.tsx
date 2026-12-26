import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import ChatMessageRow from '@/components/league/social/ChatMessageRow';
import SocialRemoveButton from '@/components/league/social/SocialRemoveButton';
import SocialReportButton from '@/components/league/social/SocialReportButton';
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import Tooltip from '@/components/ui/Tooltip';
import type { SocialMessage } from '@/types/social';
import { useState } from 'react';

function ControlledPopoverHarness() {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button">Outside target</button>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger>Open popover</PopoverTrigger>
        <PopoverContent aria-label="Test popover">
          <Command>
            <CommandInput aria-label="Filter items" />
            <CommandList>
              <CommandGroup>
                <CommandItem>First item</CommandItem>
                <CommandItem>Second item</CommandItem>
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}

const ownMessage: SocialMessage = {
  id: 'msg-1',
  leagueId: 'league-1',
  seasonId: 'season-1',
  type: 'member',
  author: {
    userId: 'user-1',
    displayName: 'Alex',
    teamName: 'Magpies',
  },
  content: 'Hello league',
  createdAt: '2026-07-20T09:00:00.000Z',
  moderationStatus: 'active',
  isOwn: true,
};

describe('Wave 4 menus, popovers, and pull-down controls', () => {
  it('focuses the first control on Popover open, navigates Command with arrow keys, and restores focus on Escape', async () => {
    const user = userEvent.setup();
    render(<ControlledPopoverHarness />);

    const trigger = screen.getByRole('button', { name: 'Open popover' });
    await user.click(trigger);

    const input = screen.getByRole('searchbox', { name: 'Filter items' });
    expect(input).toHaveFocus();

    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('button', { name: 'First item' })).toHaveFocus();

    await user.keyboard('{ArrowDown}');
    expect(screen.getByRole('button', { name: 'Second item' })).toHaveFocus();

    await user.keyboard('{ArrowUp}');
    expect(screen.getByRole('button', { name: 'First item' })).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Test popover' })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('closes Popover on outside pointerdown', async () => {
    const user = userEvent.setup();
    render(<ControlledPopoverHarness />);

    await user.click(screen.getByRole('button', { name: 'Open popover' }));
    expect(screen.getByRole('dialog', { name: 'Test popover' })).toBeInTheDocument();

    fireEvent.pointerDown(screen.getByRole('button', { name: 'Outside target' }));
    expect(screen.queryByRole('dialog', { name: 'Test popover' })).not.toBeInTheDocument();
  });

  it('positions Tooltip with fixed viewport coordinates', () => {
    render(
      <Tooltip content="Viewport anchored" portal={false}>
        <button type="button">Info</button>
      </Tooltip>
    );

    fireEvent.focus(screen.getByRole('button', { name: 'Info' }));
    const tooltip = screen.getByRole('tooltip');
    expect(tooltip.className).toContain('fixed');
    expect(tooltip.className).not.toContain('absolute');
  });

  it('styles ChatMessageRow Delete destructively, uses a 44px options trigger, and closes on Escape', async () => {
    const user = userEvent.setup();
    render(
      <ul>
        <ChatMessageRow
          message={ownMessage}
          day={null}
          continuation={false}
          colourIndex={0}
          canManage={false}
          canEdit
          onBlock={vi.fn()}
          onReport={vi.fn()}
          onRemove={vi.fn()}
          onEdit={vi.fn()}
          onDelete={vi.fn()}
        />
      </ul>
    );

    const trigger = screen.getByRole('button', { name: 'Message options for your message' });
    expect(trigger.className).toContain('size-11');

    await user.click(trigger);

    const deleteButton = screen.getByRole('button', { name: 'Delete' });
    expect(deleteButton.className).toContain('text-destructive-text');
    expect(deleteButton.className).toContain('hover:bg-destructive-soft');

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('exposes SocialRemoveButton and SocialReportButton panels as Popover dialogs that dismiss on Escape', async () => {
    const user = userEvent.setup();
    render(
      <div>
        <SocialRemoveButton label="message" onRemove={vi.fn()} />
        <SocialReportButton label="message" onReport={vi.fn()} />
      </div>
    );

    const removeTrigger = screen.getByRole('button', { name: 'Remove message' });
    expect(removeTrigger).toHaveAttribute('aria-haspopup', 'dialog');
    await user.click(removeTrigger);
    expect(screen.getByRole('alertdialog', { name: 'Remove message?' })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog', { name: 'Remove message?' })).not.toBeInTheDocument();
    expect(removeTrigger).toHaveFocus();

    const reportTrigger = screen.getByRole('button', { name: 'Report' });
    expect(reportTrigger).toHaveAttribute('aria-haspopup', 'dialog');
    await user.click(reportTrigger);
    expect(screen.getByRole('dialog', { name: 'Report message' })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Report message' })).not.toBeInTheDocument();
    expect(reportTrigger).toHaveFocus();
  });
});
