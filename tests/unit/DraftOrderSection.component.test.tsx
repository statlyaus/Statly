import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { DraftOrderSection } from '@/components/league/draftManager/DraftOrderSection';
import type { DraftManagerState } from '@/components/league/draftManager/useDraftManager';
import { useDraftOrder } from '@/components/league/draftManager/useDraftOrder';
import type { LeagueMember } from '@/types/leagues';

const members = [
  { id: 'm1', teamName: 'Alpha', role: 'OWNER' },
  { id: 'm2', teamName: 'Bravo', role: 'MEMBER' },
  { id: 'm3', teamName: 'Charlie', role: 'MEMBER' },
] as unknown as LeagueMember[];

function managerWith(overrides: Partial<DraftManagerState> = {}) {
  return {
    draftOrderRandomized: false,
    draftSettings: { pickOrder: 'manual' },
    setDraftSettings: vi.fn(),
    draftOrderMembers: members,
    randomizeDraftOrder: vi.fn(),
    reorderDraftOrder: vi.fn(),
    ...overrides,
  } as unknown as DraftManagerState;
}

const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 50)));

async function press(handle: HTMLElement, key: ' ' | 'ArrowDown') {
  fireEvent.keyDown(handle, {
    key,
    code: key === ' ' ? 'Space' : key,
    keyCode: key === ' ' ? 32 : 40,
  });
  await settle();
}

describe('DraftOrderSection', () => {
  it('lets the commissioner drag a team to a new place in the order', async () => {
    const reorderDraftOrder = vi.fn();
    render(<DraftOrderSection manager={managerWith({ reorderDraftOrder })} />);

    const handle = screen.getByRole('button', { name: 'Reorder Alpha' });
    handle.focus();
    await press(handle, ' ');
    await press(handle, 'ArrowDown');
    await press(handle, 'ArrowDown');
    await press(handle, ' ');

    expect(reorderDraftOrder).toHaveBeenCalledWith(0, 2);
  });

  it('keeps 44px move buttons as the way to reorder without dragging', () => {
    const reorderDraftOrder = vi.fn();
    render(<DraftOrderSection manager={managerWith({ reorderDraftOrder })} />);

    const order = screen.getByRole('list', { name: 'Draft order' });
    expect(within(order).getAllByRole('listitem')).toHaveLength(3);

    const down = screen.getByRole('button', { name: 'Move Bravo down in draft order' });
    fireEvent.click(down);
    expect(reorderDraftOrder).toHaveBeenCalledWith(1, 2);

    for (const control of [
      down,
      screen.getByRole('button', { name: 'Move Bravo up in draft order' }),
      screen.getByRole('button', { name: 'Reorder Bravo' }),
    ]) {
      expect(control.className).toMatch(/(^|\s)size-11(\s|$)/);
    }
  });
});

describe('useDraftOrder', () => {
  it('moves a team to any place and switches the pick order to manual', () => {
    const onPickOrderChange = vi.fn();
    const { result } = renderHook(() => useDraftOrder(members, onPickOrderChange));

    act(() => result.current.reorderDraftOrder(0, 2));

    expect(result.current.draftOrderMembers.map((member) => member.id)).toEqual([
      'm2',
      'm3',
      'm1',
    ]);
    expect(onPickOrderChange).toHaveBeenCalledWith('manual');
  });
});
