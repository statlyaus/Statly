import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useLeaveGuard } from './useLeaveGuard';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const traverseTo = vi.fn();
const navigation = Object.assign(new EventTarget(), { traverseTo });

function pressBack(): Event {
  const event = Object.assign(new Event('navigate', { cancelable: true }), {
    navigationType: 'traverse',
    destination: { key: 'previous', url: 'http://localhost/elsewhere', sameDocument: true },
  });
  act(() => {
    navigation.dispatchEvent(event);
  });
  return event;
}

function Page({ unsaved }: { unsaved: boolean }) {
  return useLeaveGuard({
    active: unsaved,
    description: 'Your changes are lost.',
    cancelLabel: 'Keep editing',
  }).dialog;
}

const question = () => screen.queryByRole('alertdialog', { name: 'Leave without saving?' });

describe('useLeaveGuard on a Back press', () => {
  beforeEach(() => {
    // jsdom has no Navigation API.
    Object.defineProperty(window, 'navigation', { value: navigation, configurable: true });
    traverseTo.mockReset();
    traverseTo.mockReturnValue({ committed: Promise.resolve(), finished: Promise.resolve() });
  });
  afterEach(() => {
    Reflect.deleteProperty(window, 'navigation');
  });

  it('asks again on a later Back when agreeing the first time went nowhere', async () => {
    render(<Page unsaved />);
    expect(pressBack().defaultPrevented).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Leave without saving' }));
    await waitFor(() => expect(traverseTo).toHaveBeenCalledWith('previous'));
    await act(async () => {});

    expect(pressBack().defaultPrevented).toBe(true);
    expect(question()).not.toBeNull();
  });

  it('drops the question once the unsaved work is gone, and does not bring it back', () => {
    const { rerender } = render(<Page unsaved />);
    pressBack();
    expect(question()).not.toBeNull();

    rerender(<Page unsaved={false} />);
    expect(question()).toBeNull();
    rerender(<Page unsaved />);
    expect(question()).toBeNull();
    expect(traverseTo).not.toHaveBeenCalled();
  });
});
