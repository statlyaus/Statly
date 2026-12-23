import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh: vi.fn() }),
}));

import { CompView } from '@/components/tipping/CompView';
import { TipSheet } from '@/components/tipping/TipSheet';
import type {
  TippingCompSummary,
  TippingCompView,
  TippingRoundView,
} from '@/server/tipping/readModels';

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

describe('CompView renewal', () => {
  it('shows a dash in place of a ladder position until there is one', () => {
    const { rerender } = render(<CompView view={SAMPLE_COMP_VIEW} />);
    expect(screen.getByRole('row', { name: /^1 Sam/ })).toBeInTheDocument();

    const unranked = SAMPLE_COMP_VIEW.ladder.map((row) => ({ ...row, rank: null }));
    rerender(<CompView view={{ ...SAMPLE_COMP_VIEW, ladder: unranked }} />);
    expect(screen.getByRole('row', { name: /^– Sam/ })).toBeInTheDocument();
  });

  it('offers the owner a renewal for next season with the name to carry over', () => {
    render(
      <CompView
        view={{
          ...SAMPLE_COMP_VIEW,
          renewal: { nextSeason: 2027, continuesIn: null, carriedFrom: null },
        }}
      />
    );

    expect(screen.getByRole('heading', { name: 'Renew for 2027' })).toBeInTheDocument();
    expect(screen.getByLabelText('Name for 2027')).toHaveValue('Office Footy');
    expect(screen.getByRole('button', { name: 'Renew for 2027' })).toBeEnabled();
  });

  it('points a renewed comp at next season and stops sharing its code', () => {
    render(
      <CompView
        view={{
          ...SAMPLE_COMP_VIEW,
          renewal: {
            nextSeason: null,
            continuesIn: { season: 2027, compId: 'comp-2' },
            carriedFrom: null,
          },
        }}
      />
    );

    expect(screen.getByText(/This comp continues in 2027/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the 2027 comp' })).toHaveAttribute(
      'href',
      '/tipping/comps/comp-2'
    );
    expect(screen.queryByText('K7M9P2Q4')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Issue new code' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Renew for/ })).not.toBeInTheDocument();
  });

  it('tells a carried-over tipster where they came from and that they can leave', () => {
    render(
      <CompView
        view={{
          ...SAMPLE_COMP_VIEW,
          comp: { ...SAMPLE_COMP_VIEW.comp, season: 2027, isOwner: false },
          renewal: {
            nextSeason: null,
            continuesIn: null,
            carriedFrom: { season: 2026, compId: 'comp-1' },
          },
        }}
      />
    );

    expect(screen.getByText(/Carried over from 2026/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'See the 2026 ladder' })).toHaveAttribute(
      'href',
      '/tipping/comps/comp-1'
    );
    expect(screen.getByRole('button', { name: 'Leave comp' })).toBeInTheDocument();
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

describe('TipSheet unsaved tips', () => {
  it('asks before a link inside the app drops unsaved tips, and stays put when told to', async () => {
    push.mockClear();
    render(<TipSheet initialView={SAMPLE_ROUND_VIEW} comps={[]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Tip all home' }));

    const link = screen.getByRole('link', { name: 'See your comps' });
    expect(fireEvent.click(link)).toBe(false);
    expect(
      await screen.findByRole('alertdialog', { name: 'Leave without saving?' })
    ).toHaveAccessibleDescription('2 tips are not saved yet and will be lost.');
    fireEvent.click(screen.getByRole('button', { name: 'Keep tipping' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByText('All 2 tipped')).toBeInTheDocument();
  });

  it('goes on to the chosen round once the player agrees to lose the tips', async () => {
    push.mockClear();
    render(<TipSheet initialView={SAMPLE_ROUND_VIEW} />);
    fireEvent.click(screen.getByRole('button', { name: 'Tip all home' }));

    fireEvent.change(screen.getByLabelText('Jump to round'), { target: { value: '2' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Leave without saving' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/tipping/play?season=2026&round=2'));
  });

  it('changes round without asking when every tip is saved', async () => {
    push.mockClear();
    render(<TipSheet initialView={SAMPLE_ROUND_VIEW} />);

    fireEvent.change(screen.getByLabelText('Jump to round'), { target: { value: '2' } });
    await waitFor(() => expect(push).toHaveBeenCalledWith('/tipping/play?season=2026&round=2'));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});

describe('TipSheet Joker card', () => {
  const comp = (jokerEnabled: boolean, season = 2026): TippingCompSummary => ({
    id: `comp-${season}-${jokerEnabled}`,
    name: 'Office Footy',
    season,
    memberCount: 4,
    isOwner: false,
    myRank: null,
    myPoints: 0,
    jokerEnabled,
  });

  it('offers the Joker only when a comp this season counts it', () => {
    const { rerender } = render(
      <TipSheet initialView={SAMPLE_ROUND_VIEW} comps={[comp(false), comp(true, 2025)]} />
    );
    expect(screen.queryByRole('button', { name: 'Play Joker on Round 1' })).not.toBeInTheDocument();
    expect(screen.getByText(/None of your 2026 comps do\./)).toBeInTheDocument();

    rerender(<TipSheet initialView={SAMPLE_ROUND_VIEW} comps={[comp(false), comp(true)]} />);
    expect(screen.getByRole('button', { name: 'Play Joker on Round 1' })).toBeEnabled();
  });
});
