import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import DataDeletionPage from '@/app/(public)/data-deletion/page';
import PrivacyPolicyPage from '@/app/(public)/privacy/page';
import { SignedInCard } from '@/components/auth/SignedInCard';
import type { AuthFormState } from '@/components/auth/useAuthForm';
import DraftStatusBanner from '@/components/draft/DraftStatusBanner';
import { getLeagueTabFromSearch } from '@/components/league/leagueTabModel';
import Alert from '@/components/ui/Alert';
import { WaiverOverview } from '@/components/waivers/WaiverPanels';
import { formatSignInMethod } from '@/contexts/AuthContext';

describe('HIG Wave 9 regressions', () => {
  it('formats active sign-in methods and shows email + method in SignedInCard', () => {
    expect(formatSignInMethod(['apple.com'])).toBe('Using Sign in with Apple');
    expect(formatSignInMethod(['google.com'])).toBe('Using Google');
    expect(formatSignInMethod([])).toBeNull();

    const form = {
      className: '',
      handleLogout: vi.fn(),
      signOutFailed: false,
    } as unknown as AuthFormState;

    render(
      <SignedInCard
        form={form}
        user={{
          uid: 'apple-1',
          displayName: 'Alex Smith',
          email: 'abc123@privaterelay.appleid.com',
          photoURL: null,
          emailVerified: true,
          providerIds: ['apple.com'],
          metadata: {},
        }}
      />
    );

    expect(screen.getByText(/Using Sign in with Apple/)).toBeInTheDocument();
    expect(screen.getByText('abc123@privaterelay.appleid.com')).toBeInTheDocument();
    expect(screen.getByText('Email verified')).toBeInTheDocument();
  });

  it('uses distinct ARIA roles for error vs status Alerts', () => {
    const { rerender } = render(<Alert type="error">Sign out failed</Alert>);
    expect(screen.getByRole('alert')).toHaveTextContent('Sign out failed');

    rerender(<Alert type="success">Saved</Alert>);
    expect(screen.getByRole('status')).toHaveTextContent('Saved');
  });

  it('shows league-aware, dismissible waiver guidance with a link to /help#waivers', () => {
    render(<WaiverOverview isFaab />);
    expect(screen.getByText(/FAAB bidding league/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'How waivers work' })).toHaveAttribute(
      'href',
      '/help#waivers'
    );

    fireEvent.click(screen.getByRole('button', { name: 'Hide waiver note' }));
    expect(screen.queryByText(/FAAB bidding league/i)).not.toBeInTheDocument();
  });

  it('keeps league-settings gated for non-admins', () => {
    expect(getLeagueTabFromSearch('league-settings', false)).toBe('team-settings');
    expect(getLeagueTabFromSearch('league-settings', true)).toBe('league-settings');
  });

  it('includes a contextual tip and help link in DraftStatusBanner', () => {
    render(<DraftStatusBanner status="SCHEDULED" />);
    expect(screen.getByText(/queue players for auto-pick/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'How the draft works' })).toHaveAttribute(
      'href',
      '/help#draft'
    );
  });

  it('says when a scheduled draft starts, in the league’s time zone', () => {
    render(
      <DraftStatusBanner
        status="SCHEDULED"
        startsAt="2027-03-05T08:30:00.000Z"
        timeZone="Australia/Melbourne"
      />
    );
    expect(screen.getByText(/it starts on Friday 5 March at 7:30/)).toBeInTheDocument();
  });

  it.each([
    [null, 'The commissioner starts it.', 'It has no start time, so start it yourself.'],
    ['2026-01-01T08:30:00.000Z', /start time has passed\. The comm/, /passed\. Start it yourself/],
  ])(
    'promises no start of its own when the start time is %s',
    (startsAt, manager, commissioner) => {
      const banner = (onStartDraft?: () => void) => (
        <DraftStatusBanner status="SCHEDULED" startsAt={startsAt} onStartDraft={onStartDraft} />
      );
      const { rerender } = render(banner());
      expect(screen.getByText(manager, { exact: false })).toBeInTheDocument();
      rerender(banner(vi.fn()));
      expect(screen.getByText(commissioner, { exact: false })).toBeInTheDocument();
      expect(screen.queryByText(/it starts/)).toBeNull();
    }
  );

  it('states deletion timeframe and discloses our own page speed measurements', () => {
    render(<DataDeletionPage />);
    expect(screen.getByText(/within 30 days/i)).toBeInTheDocument();

    render(<PrivacyPolicyPage />);
    expect(screen.getByText(/Each measurement records the page address/)).toBeInTheDocument();
  });
});
