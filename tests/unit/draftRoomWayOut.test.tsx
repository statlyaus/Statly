import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import DraftPage from '@/app/(app)/drafts/[id]/page';

/**
 * The draft room fills the screen without the app bar. Apple's full-screen guidance: keep the
 * controls people need to get around on screen. The room bar is the one way out, and it stays put
 * whatever the room is doing: loading, failing, finished or crashed.
 */

const room = vi.hoisted(() => ({ crash: false }));

vi.mock('next/navigation', () => ({
  useParams: () => ({ id: 'draft-1' }),
  unstable_rethrow: () => {},
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { uid: 'statly-dev-tester' } }),
}));

vi.mock('@/contexts/DraftContext', () => ({
  DraftProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('@/components/draft/UnifiedDraftRoom', () => ({
  default: () => {
    if (room.crash) throw new Error('board exploded');
    return <div data-testid="draft-room" />;
  },
}));

afterEach(() => {
  room.crash = false;
  vi.restoreAllMocks();
});

const wayOut = () =>
  within(screen.getByRole('navigation', { name: 'Draft room' })).getByRole('link', {
    name: 'Back to drafts',
  });

describe('the way out of the draft room', () => {
  it('sits in the room bar above the room', () => {
    render(<DraftPage />);

    expect(wayOut()).toHaveAttribute('href', '/drafts');
    expect(screen.getByTestId('draft-room')).toBeInTheDocument();
    // Leaving the room is a quiet secondary action, never the loudest control on the page.
    expect(wayOut().className).not.toMatch(/bg-product-accent\b|rounded-full/);
  });

  it('stays on screen when the room crashes', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    room.crash = true;
    render(<DraftPage />);

    expect(screen.queryByTestId('draft-room')).not.toBeInTheDocument();
    expect(wayOut()).toHaveAttribute('href', '/drafts');
  });
});
