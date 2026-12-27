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
    // jsdom's own name for itself says AppleWebKit.
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (Macintosh) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36'
    );
    traverseTo.mockReset();
    traverseTo.mockReturnValue({ committed: Promise.resolve(), finished: Promise.resolve() });
  });
  afterEach(() => {
    Reflect.deleteProperty(window, 'navigation');
    vi.restoreAllMocks();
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

  // WebKit moves its place in the history even when Back is held (seen in WebKitGTK 2.52).
  it('in Safari, puts the history right on either answer, then leaves with a plain Back', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (Macintosh) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Safari/605.1.15'
    );
    const push = vi.spyOn(window.history, 'pushState').mockImplementation(() => {});
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => {});
    render(<Page unsaved />);

    expect(pressBack().defaultPrevented).toBe(true);
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    await waitFor(() =>
      expect(push).toHaveBeenCalledWith(window.history.state, '', window.location.href)
    );
    expect(back).not.toHaveBeenCalled();

    expect(pressBack().defaultPrevented).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Leave without saving' }));
    await waitFor(() => expect(back).toHaveBeenCalledTimes(1));
    expect(push).toHaveBeenCalledTimes(2);
    expect(traverseTo).not.toHaveBeenCalled();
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
