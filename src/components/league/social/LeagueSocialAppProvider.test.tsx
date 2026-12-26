import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import LeagueSocialAppProvider from './LeagueSocialAppProvider';

const mocks = vi.hoisted(() => ({
  useAuth: vi.fn(),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: mocks.useAuth,
}));

vi.mock('@/providers/SocketProvider', () => ({
  SocketProvider: ({ uid, children }: { uid: string | null; children: React.ReactNode }) => (
    <div data-testid="socket-provider" data-uid={uid ?? 'none'}>
      {children}
    </div>
  ),
}));

vi.mock('./LeagueSocialWidgetProvider', () => ({
  LeagueSocialWidgetProvider: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="widget-provider">{children}</div>
  ),
}));

vi.mock('./LeagueSocialWidget', () => ({
  default: ({ currentUserId }: { currentUserId: string }) => (
    <div data-testid="social-widget" data-user-id={currentUserId} />
  ),
}));

describe('LeagueSocialAppProvider', () => {
  it('owns one socket around app routes and the persistent widget for an authenticated user', async () => {
    mocks.useAuth.mockReturnValue({ user: { uid: 'user-1' } });

    render(
      <LeagueSocialAppProvider>
        <main>App route</main>
      </LeagueSocialAppProvider>
    );

    expect(screen.getAllByTestId('socket-provider')).toHaveLength(1);
    expect(screen.getByTestId('socket-provider')).toHaveAttribute('data-uid', 'user-1');
    expect(screen.getByText('App route')).toBeInTheDocument();
    expect(await screen.findByTestId('social-widget')).toHaveAttribute('data-user-id', 'user-1');
  });

  it('keeps the widget API boundary without opening a socket before authentication', () => {
    mocks.useAuth.mockReturnValue({ user: null });

    render(
      <LeagueSocialAppProvider>
        <main>Restoring route</main>
      </LeagueSocialAppProvider>
    );

    expect(screen.getByTestId('widget-provider')).toBeInTheDocument();
    expect(screen.getByTestId('socket-provider')).toHaveAttribute('data-uid', 'none');
    expect(screen.queryByTestId('social-widget')).not.toBeInTheDocument();
  });

  describe('what is open on the page', () => {
    function TradeForm() {
      const [open, setOpen] = useState(false);
      return open ? (
        <p>Trade form</p>
      ) : (
        <button onClick={() => setOpen(true)}>Propose trade</button>
      );
    }
    const page = () => (
      <LeagueSocialAppProvider>
        <TradeForm />
      </LeagueSocialAppProvider>
    );
    const signedInAs = (uid: string | null, loading = false) =>
      mocks.useAuth.mockReturnValue({
        user: uid ? { uid } : null,
        loading,
        initialUserId: 'user-1',
      });

    // Sign-in finishes loading a moment after the page shows; a form opened in that moment used to
    // close itself and lose what was in it.
    it('stays open when sign-in finishes loading', () => {
      signedInAs(null, true);
      const { rerender } = render(page());
      fireEvent.click(screen.getByRole('button', { name: 'Propose trade' }));

      signedInAs('user-1');
      rerender(page());

      expect(screen.getByTestId('socket-provider')).toHaveAttribute('data-uid', 'user-1');
      expect(screen.getByText('Trade form')).toBeInTheDocument();
    });

    // Another tab can sign out or switch account without reloading this one.
    it.each([
      ['signing out', null],
      ['switching account', 'user-2'],
    ])('is cleared by %s, so the next person never sees it', (_, next) => {
      signedInAs('user-1');
      const { rerender } = render(page());
      fireEvent.click(screen.getByRole('button', { name: 'Propose trade' }));

      signedInAs(next);
      rerender(page());

      expect(screen.queryByText('Trade form')).not.toBeInTheDocument();
    });
  });
});
