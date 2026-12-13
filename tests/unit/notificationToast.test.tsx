import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NotificationToast, useNotification } from '@/hooks/useNotification';

// Exit animations run on animation frames, not the fake clock; render without them.
vi.mock('framer-motion', async () => {
  const React = await vi.importActual<typeof import('react')>('react');
  const MotionDiv = ({
    initial: _initial,
    animate: _animate,
    exit: _exit,
    ...props
  }: React.HTMLAttributes<HTMLDivElement> & {
    initial?: unknown;
    animate?: unknown;
    exit?: unknown;
  }) => React.createElement('div', props);
  return {
    AnimatePresence: ({ children }: { children: React.ReactNode }) => children,
    motion: { div: MotionDiv },
  };
});

// Apple HIG, Text views: useful text such as an error message should stay put long enough to be
// selected and copied. Success and info notices still leave on their own.
function Harness() {
  const { notification, showNotification, hideNotification } = useNotification();
  return (
    <>
      <button type="button" onClick={() => showNotification('error', 'Failed to pause draft: 503')}>
        fail
      </button>
      <button type="button" onClick={() => showNotification('success', 'Draft paused.')}>
        succeed
      </button>
      <NotificationToast notification={notification} onDismiss={hideNotification} />
    </>
  );
}

describe('NotificationToast', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('keeps an error up until it is dismissed', () => {
    render(<Harness />);
    act(() => screen.getByRole('button', { name: 'fail' }).click());
    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.getByRole('alert')).toHaveTextContent('Failed to pause draft: 503');

    act(() => screen.getByRole('button', { name: 'Dismiss' }).click());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('lets a success notice leave on its own', () => {
    render(<Harness />);
    act(() => screen.getByRole('button', { name: 'succeed' }).click());
    expect(screen.getByRole('status')).toHaveTextContent('Draft paused.');

    act(() => vi.advanceTimersByTime(6_000));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('does not let an earlier success timer clear a later error', () => {
    render(<Harness />);
    act(() => screen.getByRole('button', { name: 'succeed' }).click());
    act(() => screen.getByRole('button', { name: 'fail' }).click());
    act(() => vi.advanceTimersByTime(10_000));
    expect(screen.getByRole('alert')).toHaveTextContent('Failed to pause draft: 503');
  });
});
