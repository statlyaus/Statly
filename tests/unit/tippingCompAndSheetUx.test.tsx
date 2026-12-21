import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

import { CompView } from '@/components/tipping/CompView';
import { TipSheet } from '@/components/tipping/TipSheet';
import type { TippingCompView, TippingRoundView } from '@/server/tipping/readModels';

const SAMPLE_COMP_VIEW: TippingCompView = {
  comp: {
    id: 'comp-1',
    name: 'Office Footy',
    season: 2026,
    inviteCode: 'K7M9P2Q4',
    missedTip: 'AWAY',
    perfectRoundBonus: 0,
    isOwner: true,
    rulesLocked: false,
  },
  ladder: [
    {
      userId: 'user-1',
      name: 'Sam',
      isMe: true,
      rank: 1,
      points: 12,
      correct: 12,
      marginError: 18,
      perfectRounds: 0,
      currentStreak: 3,
      bestStreak: 4,
    },
  ],
  round: 1,
  rounds: [1],
  roundMatches: [],
  roundPicks: [],
  roundWinners: [],
};

const SAMPLE_ROUND_VIEW: TippingRoundView = {
  season: 2026,
  round: 1,
  rounds: [1, 2],
  tipped: 0,
  correct: 0,
  marginError: null,
  nextLockAt: '2026-03-19T08:30:00.000Z',
  matches: [
    {
      matchUid: '2026-R1-CAR-COL',
      homeTeam: 'Carlton',
      awayTeam: 'Collingwood',
      venue: 'MCG',
      startTimeUtc: '2026-03-19T08:30:00.000Z',
      locked: false,
      isMarginMatch: true,
      homePoints: null,
      awayPoints: null,
      winner: null,
      myTip: null,
      outcome: 'open',
      split: null,
    },
    {
      matchUid: '2026-R1-GEE-HAW',
      homeTeam: 'Geelong',
      awayTeam: 'Hawthorn',
      venue: 'GMHBA Stadium',
      startTimeUtc: '2026-03-20T08:30:00.000Z',
      locked: false,
      isMarginMatch: false,
      homePoints: null,
      awayPoints: null,
      winner: null,
      myTip: null,
      outcome: 'open',
      split: null,
    },
  ],
};

describe('CompView settings parity', () => {
  it('uses chip controls for perfect-round bonus and updates forgotten-tip hint live', () => {
    render(<CompView view={SAMPLE_COMP_VIEW} />);

    expect(
      screen.getByText('A match you forget to tip counts as a tip for the away team.')
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'None' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Save settings' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Home team' }));
    expect(
      screen.getByText('A match you forget to tip counts as a tip for the home team.')
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '+2' }));
    expect(screen.getByRole('button', { name: '+2' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Save settings' })).toBeEnabled();
  });
});

describe('TipSheet progress and sticky save bar', () => {
  it('shows live tipped progress and activates the sticky save bar when picks change', () => {
    const { container } = render(<TipSheet initialView={SAMPLE_ROUND_VIEW} />);

    expect(screen.getByText('0 of 2 tipped')).toBeInTheDocument();
    expect(container.querySelector('[data-sticky-save="false"]')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Carlton/ }));
    expect(screen.getByText('1 of 2 tipped')).toBeInTheDocument();
    expect(container.querySelector('[data-sticky-save="true"]')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save tips' })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: /Geelong/ }));
    expect(screen.getByText('All 2 tipped')).toBeInTheDocument();
  });

  it('supports quick-fill, margin presets, and discarding unsaved changes', () => {
    render(<TipSheet initialView={SAMPLE_ROUND_VIEW} />);

    fireEvent.click(screen.getByRole('button', { name: 'Tip all home' }));
    expect(screen.getByText('All 2 tipped')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '18 pts' }));
    expect(screen.getByLabelText('Winning margin')).toHaveValue(18);

    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    expect(screen.getByText('0 of 2 tipped')).toBeInTheDocument();
  });
});
