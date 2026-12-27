import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const { push, refresh } = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh }),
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
  myTips: { own: false, offered: false, kept: [] },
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

describe('CompView, the things tipsters say other sites get wrong', () => {
  it('says who won once the Grand Final is decided, sharing a tie', () => {
    const [sam] = SAMPLE_COMP_VIEW.ladder;
    const { rerender } = render(<CompView view={SAMPLE_COMP_VIEW} />);
    expect(screen.queryByText(/the 2026 comp on/)).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Ladder' })).toBeInTheDocument();

    rerender(<CompView view={{ ...SAMPLE_COMP_VIEW, finished: true }} />);
    expect(screen.getByText('Sam won the 2026 comp on 12 points.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Final ladder' })).toBeInTheDocument();

    const tied = [sam, { ...sam, userId: 'user-2', name: 'Alex', isMe: false }];
    rerender(<CompView view={{ ...SAMPLE_COMP_VIEW, finished: true, ladder: tied }} />);
    expect(screen.getByText('Sam and Alex shared the 2026 comp on 12 points.')).toBeInTheDocument();
  });

  it('names the finals and says that they count', () => {
    render(
      <CompView
        view={{ ...SAMPLE_COMP_VIEW, round: 27, rounds: [25, 26, 27, 28], lastHomeAwayRound: 24 }}
      />
    );
    expect(screen.getByRole('heading', { name: 'Preliminary finals tips' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Semi-finals' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Grand final' })).toBeInTheDocument();
    expect(screen.getByText(/finals included/)).toBeInTheDocument();
  });

  it('lists who is still to tip when the server sends it', () => {
    render(
      <CompView
        view={{
          ...SAMPLE_COMP_VIEW,
          stillToTip: [
            { userId: 'user-1', name: 'Sam', matches: 1 },
            { userId: 'user-2', name: 'Alex', matches: 9 },
          ],
        }}
      />
    );
    expect(
      screen.getByText(/Still to tip: Sam \(1 match\) and Alex \(9 matches\)/)
    ).toBeInTheDocument();
  });

  it('asks for the page again only after a minute or more away', () => {
    vi.useFakeTimers();
    refresh.mockClear();
    const visible = vi.spyOn(document, 'visibilityState', 'get');
    const go = (state: DocumentVisibilityState) => {
      visible.mockReturnValue(state);
      document.dispatchEvent(new Event('visibilitychange'));
    };
    render(<CompView view={SAMPLE_COMP_VIEW} />);

    go('hidden');
    vi.advanceTimersByTime(20_000);
    go('visible');
    expect(refresh).not.toHaveBeenCalled();

    go('hidden');
    vi.advanceTimersByTime(60_000);
    go('visible');
    expect(refresh).toHaveBeenCalledTimes(1);
    visible.mockRestore();
    vi.useRealTimers();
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
    ownTips: false,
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

describe('different tips in one comp', () => {
  const [first, second] = SAMPLE_ROUND_VIEW.matches;
  const compSheet: TippingRoundView = {
    ...SAMPLE_ROUND_VIEW,
    comp: { id: 'comp-1', name: 'Office Footy' },
    matches: [
      {
        ...first,
        myTip: { pickedClub: 'Collingwood', margin: 12 },
        usualTip: { pickedClub: 'Carlton', margin: 20 },
      },
      {
        ...second,
        myTip: { pickedClub: 'Geelong', margin: null },
        usualTip: { pickedClub: 'Geelong', margin: null },
      },
    ],
  };
  const officeFooty: TippingCompSummary = {
    id: 'comp-1',
    name: 'Office Footy',
    season: 2026,
    memberCount: 4,
    isOwner: false,
    myRank: null,
    myPoints: 0,
    jokerEnabled: false,
    ownTips: true,
  };

  it('names the comp, marks only the changed match and puts the usual tip back', () => {
    render(<TipSheet initialView={compSheet} comps={[officeFooty]} />);
    expect(screen.getByRole('button', { name: 'Office Footy' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.getByText(/These count only in Office Footy/)).toBeInTheDocument();
    const useUsual = screen.getAllByRole('button', { name: /^Use usual tip/ });
    expect(useUsual).toHaveLength(1);

    fireEvent.click(useUsual[0]);
    expect(screen.queryByRole('button', { name: /^Use usual tip/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Carlton/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('shows no switch to someone with one set of tips', () => {
    render(
      <TipSheet initialView={SAMPLE_ROUND_VIEW} comps={[{ ...officeFooty, ownTips: false }]} />
    );
    expect(screen.queryByRole('button', { name: 'Usual tips' })).not.toBeInTheDocument();
    expect(screen.getByText(/Your tips count in every comp you are in/)).toBeInTheDocument();
  });

  it('offers the choice on the comp page only when it is worth making', () => {
    const { rerender } = render(<CompView view={SAMPLE_COMP_VIEW} />);
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    rerender(
      <CompView view={{ ...SAMPLE_COMP_VIEW, myTips: { own: false, offered: true, kept: [] } }} />
    );
    expect(screen.getByRole('radio', { name: /Use my usual tips/ })).toBeChecked();
    expect(screen.queryByRole('link', { name: 'Tip for this comp' })).not.toBeInTheDocument();
    rerender(
      <CompView view={{ ...SAMPLE_COMP_VIEW, myTips: { own: true, offered: true, kept: [] } }} />
    );
    expect(screen.getByRole('link', { name: 'Tip for this comp' })).toHaveAttribute(
      'href',
      '/tipping/play?season=2026&comp=comp-1'
    );
  });

  it('names a tip that could not go back to the usual one', () => {
    const kept = [
      {
        matchUid: 'm1',
        homeTeam: 'Carlton',
        awayTeam: 'Richmond',
        pickedClub: 'Richmond',
        margin: 12,
      },
    ];
    render(
      <CompView view={{ ...SAMPLE_COMP_VIEW, myTips: { own: false, offered: true, kept } }} />
    );
    expect(screen.getByText(/One tip you picked for this comp/)).toBeInTheDocument();
    expect(
      screen.getByText('Carlton v Richmond, where you have Richmond by 12')
    ).toBeInTheDocument();
  });
});
