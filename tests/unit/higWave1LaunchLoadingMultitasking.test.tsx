import '@testing-library/jest-dom/vitest';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { Spinner } from '@/components/ui/Spinner';
import { PageLoading } from '@/components/ui/PageLoading';
import DashboardLoading from '@/components/dashboard/DashboardLoading';
import RankingsLoading from '@/app/(app)/rankings/loading';
import {
  clearTradeComposerDraft,
  readTradeComposerDraft,
  writeTradeComposerDraft,
} from '@/components/league/trades/tradeComposerState';

describe('Wave 1 launch, loading, progress, and multitasking helpers', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it('renders Spinner label visibly by default and hides it visually when hideLabel is set', () => {
    const { rerender } = render(<Spinner label="Loading waivers" />);
    const visibleLabel = screen.getByText('Loading waivers');
    expect(visibleLabel).toBeVisible();
    expect(visibleLabel).not.toHaveClass('sr-only');
    expect(screen.getByRole('status')).toBeInTheDocument();

    rerender(<Spinner label="Loading waivers" hideLabel />);
    expect(screen.getByText('Loading waivers')).toHaveClass('sr-only');
  });

  it('renders PageLoading with min-h-[60vh] and visible loading text', () => {
    const { container } = render(<PageLoading />);
    expect(container.firstChild).toHaveClass('min-h-[60vh]');
    expect(container.firstChild).not.toHaveClass('h-screen');
    expect(screen.getByText('Loading the page')).toBeVisible();
  });

  it('renders DashboardLoading and RankingsLoading with accessible skeleton status', () => {
    const { unmount } = render(<DashboardLoading />);
    expect(screen.getByRole('status')).toBeInTheDocument();
    expect(screen.getByText('Loading your leagues')).toHaveClass('sr-only');
    unmount();

    render(<RankingsLoading />);
    const status = screen.getByRole('status');
    expect(status).toHaveAttribute('aria-busy', 'true');
    expect(status.querySelector('.animate-pulse')).toHaveClass('motion-reduce:animate-none');
    expect(screen.getByText('Loading rankings')).toHaveClass('sr-only');
  });

  it('persists and clears TradeComposer draft state scoped by leagueId', () => {
    expect(readTradeComposerDraft('league-a')).toBeNull();

    writeTradeComposerDraft('league-a', {
      partnerId: 'member-2',
      sendingPlayerIds: ['p1'],
      receivingPlayerIds: ['p2'],
      message: 'Swap mids',
    });

    expect(readTradeComposerDraft('league-a')).toEqual({
      partnerId: 'member-2',
      sendingPlayerIds: ['p1'],
      receivingPlayerIds: ['p2'],
      message: 'Swap mids',
    });
    expect(readTradeComposerDraft('league-b')).toBeNull();

    // Writing an empty draft removes the stored entry.
    writeTradeComposerDraft('league-a', {
      partnerId: 'member-2',
      sendingPlayerIds: [],
      receivingPlayerIds: [],
      message: '   ',
    });
    expect(readTradeComposerDraft('league-a')).toBeNull();

    writeTradeComposerDraft('league-a', {
      partnerId: 'member-2',
      sendingPlayerIds: ['p1'],
      receivingPlayerIds: [],
      message: '',
    });
    clearTradeComposerDraft('league-a');
    expect(readTradeComposerDraft('league-a')).toBeNull();
  });
});
