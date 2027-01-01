import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import LeagueSocialWidget, {
  getDraftIdFromPathname,
  UNREAD_POLL_INTERVAL_MS,
} from './LeagueSocialWidget';
import { LeagueChatLauncherSlot, LeagueSocialWidgetProvider } from './LeagueSocialWidgetProvider';

const mocks = vi.hoisted(() => ({
  authenticatedFetch: vi.fn(),
  socket: null as unknown,
}));
const navigation = vi.hoisted(() => ({ pathname: '/players', search: '' }));

vi.mock('next/navigation', () => ({
  usePathname: () => navigation.pathname,
  useSearchParams: () => new URLSearchParams(navigation.search ?? ''),
}));

vi.mock('@/contexts/SocketContext', () => ({
  useSocket: () => mocks.socket,
}));

vi.mock('@/lib/authenticatedFetch', () => ({
  authenticatedFetch: mocks.authenticatedFetch,
}));

vi.mock('./LeagueSocialShell', () => ({
  default: ({
    visible,
    composerContext,
    showHeader,
    compact,
    className,
    composerLabel,
    composerSurface,
  }: {
    visible?: boolean;
    composerContext?: { title: string } | null;
    showHeader?: boolean;
    compact?: boolean;
    className?: string;
    composerLabel?: string;
    composerSurface?: { type: 'league-chat' } | { type: 'draft-chat'; draftId: string };
  }) => (
    <>
      <a href="/leagues/league-1/teams/member-2" onClick={(event) => event.preventDefault()}>
        A team page
      </a>
      <button
        type="button"
        data-testid="social-shell-control"
        data-visible={visible ? 'true' : 'false'}
        data-show-header={showHeader ? 'true' : 'false'}
        data-compact={compact ? 'true' : 'false'}
        data-class-name={className}
        data-composer-label={composerLabel}
        data-composer-surface={composerSurface?.type}
        data-draft-id={composerSurface?.type === 'draft-chat' ? composerSurface.draftId : undefined}
      >
        {composerContext?.title ?? 'Composer control'}
      </button>
    </>
  ),
}));

describe('LeagueSocialWidget', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    navigation.pathname = '/players';
    document.cookie = 'statly_last_league_id=league-1; path=/';
    window.requestAnimationFrame = (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    };
    mocks.authenticatedFetch.mockImplementation(async (url: string) => ({
      ok: true,
      json: async () =>
        url.endsWith('/social/summary')
          ? {
              success: true,
              data: {
                // The chat button adds the coach's DMs and groups to league chat.
                unread: { chat: 1, conversations: 1, board: 3, activity: 0 },
              },
            }
          : {
              success: true,
              data: {
                league: { id: 'league-1', name: 'Premier League' },
              },
            },
    }));
  });

  it('keeps the social shell mounted and restores panel focus across minimize and reopen', async () => {
    const user = userEvent.setup();
    render(
      <LeagueSocialWidgetProvider>
        <LeagueSocialWidget currentUserId="user-1" />
      </LeagueSocialWidgetProvider>
    );

    const launcher = await screen.findByRole('button', { name: /open league chat/i });
    expect(launcher).toHaveAttribute('title', 'Open league chat (2 unread)');
    expect(launcher).toHaveClass(
      'size-14',
      'rounded-cut-float',
      'shadow-hard',
      'bottom-[calc(1.5rem+env(safe-area-inset-bottom)+var(--page-bar))]',
      'right-[calc(1.5rem+env(safe-area-inset-right))]',
      'bg-product-accent'
    );
    expect(launcher.querySelector('svg')).toHaveClass('size-7');
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /2 unread/i })).toBeInTheDocument()
    );

    await user.click(launcher);
    const panel = screen.getByLabelText('League chat');
    const shellControl = screen.getByTestId('social-shell-control');
    expect(screen.getByRole('heading', { name: 'Premier League' })).toBeInTheDocument();
    expect(panel).toHaveClass(
      'bg-card',
      // Above the sticky app header (z-50), which would otherwise cover the chat tabs on a phone.
      'max-md:z-[60]',
      'inset-0',
      'h-[100dvh]',
      'w-full',
      'sm:w-[clamp(26.25rem,32vw,30rem)]',
      'sm:h-[clamp(36.25rem,76dvh,45rem)]',
      'sm:max-w-[calc(100vw-3rem)]',
      'sm:max-h-[calc(100dvh-3rem-var(--phone-tab-bar)-var(--page-bar))]'
    );
    expect(shellControl).toHaveAttribute('data-visible', 'true');
    expect(shellControl).toHaveAttribute('data-show-header', 'false');
    expect(shellControl).toHaveAttribute('data-compact', 'true');
    expect(shellControl).toHaveAttribute(
      'data-composer-label',
      'Message the members of Premier League'
    );
    expect(shellControl).toHaveAttribute('data-composer-surface', 'league-chat');
    expect(shellControl).toHaveAttribute(
      'data-class-name',
      expect.stringContaining('h-full !min-h-0')
    );
    expect(screen.queryByRole('button', { name: /close league social/i })).not.toBeInTheDocument();

    shellControl.focus();
    await user.keyboard('{Escape}');
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /open league chat/i })).toHaveFocus()
    );
    expect(screen.getByTestId('social-shell-control')).toHaveAttribute('data-visible', 'false');

    await user.click(screen.getByRole('button', { name: /open league chat/i }));
    await waitFor(() => expect(screen.getByTestId('social-shell-control')).toHaveFocus());
    expect(screen.getByTestId('social-shell-control')).toHaveAttribute('data-visible', 'true');
  });

  it('goes away once the server says the coach is no longer in the league', async () => {
    mocks.authenticatedFetch.mockImplementation(async () => ({
      ok: false,
      status: 403,
      json: async () => ({ success: false }),
    }));
    render(
      <LeagueSocialWidgetProvider>
        <LeagueSocialWidget currentUserId="user-1" />
      </LeagueSocialWidgetProvider>
    );

    await waitFor(() =>
      expect(screen.queryByRole('button', { name: /open league chat/i })).not.toBeInTheDocument()
    );
  });

  it('ignores an aborted summary response after the effective league changes', async () => {
    navigation.pathname = '/leagues/league-a';
    let resolveLeagueA:
      | ((value: {
          ok: boolean;
          json: () => Promise<{
            success: boolean;
            data: { unread: { chat: number; board: number; activity: number } };
          }>;
        }) => void)
      | undefined;
    const leagueASummary = new Promise<{
      ok: boolean;
      json: () => Promise<{
        success: boolean;
        data: { unread: { chat: number; board: number; activity: number } };
      }>;
    }>((resolve) => {
      resolveLeagueA = resolve;
    });
    mocks.authenticatedFetch.mockImplementation(async (url: string) => {
      if (url === '/api/leagues/league-a/social/summary') return leagueASummary;
      if (url === '/api/leagues/league-b/social/summary') {
        return {
          ok: true,
          json: async () => ({
            success: true,
            data: { unread: { chat: 1, board: 0, activity: 0 } },
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          success: true,
          data: { league: { name: url.includes('league-a') ? 'League A' : 'League B' } },
        }),
      };
    });

    const rendered = render(
      <LeagueSocialWidgetProvider>
        <LeagueSocialWidget currentUserId="user-1" />
      </LeagueSocialWidgetProvider>
    );
    await waitFor(() =>
      expect(mocks.authenticatedFetch).toHaveBeenCalledWith(
        '/api/leagues/league-a/social/summary',
        expect.objectContaining({ signal: expect.any(AbortSignal) }),
        'user-1'
      )
    );

    navigation.pathname = '/leagues/league-b';
    rendered.rerender(
      <LeagueSocialWidgetProvider>
        <LeagueSocialWidget currentUserId="user-1" />
      </LeagueSocialWidgetProvider>
    );
    await screen.findByRole('button', { name: /1 unread/i });

    resolveLeagueA?.({
      ok: true,
      json: async () => ({
        success: true,
        data: { unread: { chat: 9, board: 0, activity: 0 } },
      }),
    });
    await Promise.resolve();

    expect(screen.getByRole('button', { name: /1 unread/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /9 unread/i })).not.toBeInTheDocument();
    const leagueASummaryCall = mocks.authenticatedFetch.mock.calls.find(
      ([url]) => url === '/api/leagues/league-a/social/summary'
    );
    expect((leagueASummaryCall?.[1] as RequestInit).signal).toMatchObject({ aborted: true });
  });

  it.each([
    { screenName: 'a phone, where it covers the page', phone: true },
    { screenName: 'a wider screen, where it does not', phone: false },
  ])('follows a link from the chat on $screenName', async ({ phone }) => {
    const user = userEvent.setup();
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: phone && query.includes('width'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    try {
      render(
        <LeagueSocialWidgetProvider>
          <LeagueSocialWidget currentUserId="user-1" />
        </LeagueSocialWidgetProvider>
      );
      await user.click(await screen.findByRole('button', { name: /open league chat/i }));
      await user.click(screen.getByText('A team page'));
      expect(screen.getByTestId('social-shell-control')).toHaveAttribute(
        'data-visible',
        phone ? 'false' : 'true'
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('moves the chat button into the app header on phones and returns focus to it', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('width <'),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    try {
      render(
        <LeagueSocialWidgetProvider>
          <div role="banner">
            <LeagueChatLauncherSlot />
          </div>
          <LeagueSocialWidget currentUserId="user-1" />
        </LeagueSocialWidgetProvider>
      );
      const header = screen.getByRole('banner');
      const launcher = await within(header).findByRole('button', { name: /open league chat/i });
      expect(launcher).not.toHaveClass('fixed');

      await user.click(launcher);
      await user.click(screen.getByRole('button', { name: 'Close league chat' }));
      await waitFor(() =>
        expect(within(header).getByRole('button', { name: /open league chat/i })).toHaveFocus()
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('scopes the shared composer to the active draft-room route', async () => {
    navigation.pathname = '/drafts/draft%2042';
    const user = userEvent.setup();
    render(
      <LeagueSocialWidgetProvider>
        <LeagueSocialWidget currentUserId="user-1" />
      </LeagueSocialWidgetProvider>
    );

    await user.click(await screen.findByRole('button', { name: /open league chat/i }));
    const shellControl = screen.getByTestId('social-shell-control');

    expect(shellControl).toHaveAttribute('data-composer-surface', 'draft-chat');
    expect(shellControl).toHaveAttribute('data-draft-id', 'draft 42');
  });

  it('recognizes only live draft-room routes as draft composer surfaces', () => {
    expect(getDraftIdFromPathname('/drafts/draft-42')).toBe('draft-42');
    expect(getDraftIdFromPathname('/drafts/draft-42/')).toBe('draft-42');
    expect(getDraftIdFromPathname('/drafts/create')).toBeNull();
    expect(getDraftIdFromPathname('/drafts/history')).toBeNull();
    expect(getDraftIdFromPathname('/drafts/settings')).toBeNull();
    expect(getDraftIdFromPathname('/drafts/draft-42/settings')).toBeNull();
  });
  it('polls the unread badge while no live room is delivering events', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    try {
      render(
        <LeagueSocialWidgetProvider>
          <LeagueSocialWidget currentUserId="user-1" />
        </LeagueSocialWidgetProvider>
      );
      await waitFor(() =>
        expect(screen.getByRole('button', { name: /2 unread/i })).toBeInTheDocument()
      );

      mocks.authenticatedFetch.mockImplementation(async () => ({
        ok: true,
        json: async () => ({
          success: true,
          data: { unread: { chat: 6, board: 3, activity: 0 } },
        }),
      }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(UNREAD_POLL_INTERVAL_MS);
      });

      await waitFor(() =>
        expect(screen.getByRole('button', { name: /6 unread/i })).toBeInTheDocument()
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('says it is reconnecting only while requests fail, not while the live connection is down', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    const answer = mocks.authenticatedFetch.getMockImplementation();
    const poll = () =>
      act(async () => {
        await vi.advanceTimersByTimeAsync(UNREAD_POLL_INTERVAL_MS);
      });
    // The live connection never opens, as when no Socket.IO server can be reached.
    const handlers = new Map<string, (event?: unknown) => void>();
    mocks.socket = {
      connected: false,
      on: (event: string, handler: (event?: unknown) => void) => handlers.set(event, handler),
      off: vi.fn(),
      emit: vi.fn(),
      io: { on: vi.fn(), off: vi.fn() },
    };
    try {
      render(
        <LeagueSocialWidgetProvider>
          <LeagueSocialWidget currentUserId="user-1" />
        </LeagueSocialWidgetProvider>
      );
      fireEvent.click(await screen.findByRole('button', { name: /2 unread/i }));
      act(() => handlers.get('connect_error')?.());
      expect(screen.queryByText('Reconnecting…')).not.toBeInTheDocument();

      mocks.authenticatedFetch.mockRejectedValue(new TypeError('Failed to fetch'));
      await poll();
      expect(await screen.findByText('Reconnecting…')).toBeInTheDocument();

      mocks.authenticatedFetch.mockImplementation(answer!);
      await poll();
      await waitFor(() => expect(screen.queryByText('Reconnecting…')).not.toBeInTheDocument());

      // A failure while the room was live is old news once the room drops: ask again first.
      const emit = (mocks.socket as { emit: ReturnType<typeof vi.fn> }).emit;
      act(() => handlers.get('connect')?.());
      act(() => emit.mock.calls.at(-1)?.[2]({ ok: true }));
      mocks.authenticatedFetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
      await act(async () => handlers.get('social:message')?.({ leagueId: 'league-1' }));
      await act(async () => handlers.get('disconnect')?.());
      expect(screen.queryByText('Reconnecting…')).not.toBeInTheDocument();
    } finally {
      mocks.socket = null;
      vi.useRealTimers();
    }
  });
});
