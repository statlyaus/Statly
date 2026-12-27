import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { refresh, savePick, saveName } = vi.hoisted(() => ({
  refresh: vi.fn(),
  savePick: vi.fn(),
  saveName: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('@/lib/tippingClient', () => ({
  saveGauntletPick: savePick,
  saveAccountName: saveName,
}));

import { GauntletBoard } from '@/components/tipping/GauntletBoard';
import { GauntletCard } from '@/components/tipping/gauntlet/GauntletCard';
import type {
  GauntletHistoryEntry,
  GauntletMatchOption,
  GauntletPlayerRow,
  GauntletResult,
  GauntletView,
} from '@/server/tipping/gauntletView';
import type { TeamLadderStanding } from '@/server/tipping/matchIntel';

const SUNDAY_LAST = '2026-04-19T07:10:00.000Z';

function standing(club: string, changes: Partial<TeamLadderStanding>): TeamLadderStanding {
  const level = {
    rank: 1,
    played: 5,
    wins: 0,
    losses: 0,
    draws: 0,
    pointsFor: 400,
    pointsAgainst: 400,
    premiershipPoints: 0,
    percentage: 100,
  };
  return { club, ladderSeason: 2026, ...level, ...changes };
}

function match(
  homeTeam: string,
  awayTeam: string,
  changes: Partial<GauntletMatchOption> = {}
): GauntletMatchOption {
  return {
    matchUid: `${homeTeam}-${awayTeam}`,
    homeTeam,
    awayTeam,
    venue: 'MCG',
    startTimeUtc: '2026-04-16T09:30:00.000Z',
    started: false,
    homeUsedInRound: null,
    awayUsedInRound: null,
    intel: {
      homeLadder: standing(homeTeam, { rank: 16, wins: 1, losses: 4 }),
      awayLadder: standing(awayTeam, { rank: 2, wins: 3, losses: 1, draws: 1 }),
      homeForm: [{ result: 'L', opponent: awayTeam, margin: 9, season: 2026, round: 5 }],
      awayForm: [],
      h2h: null,
      homeVenueRecord: { venue: 'MCG', wins: 2, losses: 1, draws: 0, played: 3 },
    },
    score: null,
    abandoned: false,
    ...changes,
  };
}

const MATCHES = [
  match('Carlton', 'Collingwood'),
  match('Geelong', 'Western Bulldogs', { homeUsedInRound: 5 }),
  match('Brisbane', 'Melbourne', { startTimeUtc: '2026-04-19T05:15:00.000Z' }),
  match('West Coast', 'Fremantle', { startTimeUtc: SUNDAY_LAST, venue: 'Perth Stadium' }),
];

function player(name: string, changes: Partial<GauntletPlayerRow> = {}): GauntletPlayerRow {
  return { rank: 1, name, isYou: false, margin: 100, outRound: null, pick: null, ...changes };
}

const HISTORY: GauntletHistoryEntry[] = [
  { round: 1, outcome: 'won', club: 'Melbourne', opponent: 'St Kilda', margin: 13 },
  { round: 2, outcome: 'drew', club: 'Geelong', opponent: 'Sydney', margin: 0 },
];

function view(changes: Partial<GauntletView> = {}): GauntletView {
  return {
    season: 2026,
    phase: 'in',
    round: 6,
    entrants: 48,
    stillIn: 20,
    roundsSurvived: 5,
    pick: null,
    pickBy: SUNDAY_LAST,
    out: null,
    winners: [],
    pickerRound: 6,
    nextRound: 7,
    pickerNextRound: 7,
    entriesClose: '2026-03-12T08:30:00.000Z',
    firstRound: 1,
    lastRound: 24,
    roundUnderWay: false,
    aheadPick: null,
    needsName: false,
    margin: 310,
    rank: 4,
    clubsLeft: 13,
    clubsTotal: 18,
    history: HISTORY,
    leftAfter: [
      { round: 1, left: 47 },
      { round: 2, left: 39 },
    ],
    shownRound: 5,
    players: [
      player('Rohan K', { margin: 374 }),
      player('Robert A', { rank: 2, isYou: true, margin: 310 }),
    ],
    playersTotal: 2,
    outThisRound: [],
    outThisRoundTotal: 0,
    waitingOn: null,
    matches: MATCHES,
    result: null,
    ...changes,
  };
}

const openPick = {
  club: 'Brisbane',
  startTimeUtc: '2026-04-19T05:15:00.000Z',
  outcome: 'open' as const,
  margin: null,
  resultLate: false,
};
const beforeRoundOne: Partial<GauntletView> = {
  round: 1,
  pickerRound: 1,
  nextRound: 2,
  pickerNextRound: 2,
  entrants: 31,
  shownRound: null,
  leftAfter: [],
  history: [],
  players: [],
  playersTotal: 0,
  roundsSurvived: 0,
};

function result(changes: Partial<GauntletResult> = {}): GauntletResult {
  return {
    how: 'last-in',
    round: 13,
    winners: [{ name: 'Dani V', isYou: false }],
    margin: 460,
    roundsSurvived: 13,
    winnerHistory: HISTORY,
    contenders: 2,
    runnerUp: null,
    lastOut: {
      name: 'Tilly O',
      isYou: false,
      club: 'Collingwood',
      opponent: 'Melbourne',
      margin: 8,
    },
    ...changes,
  };
}

const text = () => document.body.textContent?.replace(/\u00a0/g, ' ') ?? '';
const club = (name: RegExp) => screen.getByRole('button', { name });

beforeEach(() => {
  savePick.mockResolvedValue({ ok: true, data: { saved: {} } });
  saveName.mockResolvedValue({ ok: true, data: undefined });
});

describe('GauntletBoard picking', () => {
  it('says there is no fixture yet', () => {
    render(<GauntletBoard view={view({ phase: 'no-fixture', round: null, matches: [] })} />);
    expect(
      screen.getByRole('heading', { level: 1, name: 'No Gauntlet fixture yet' })
    ).toBeVisible();
  });

  it('opens entries with the closing day, date and zone and the rules beside the picker', () => {
    render(
      <GauntletBoard
        view={view({ ...beforeRoundOne, phase: 'entry', pickBy: '2026-03-12T08:30:00.000Z' })}
      />
    );
    expect(text()).toContain('first match starts at 7:30 pm AEDT on Thursday 12 March.');
    expect(text()).toContain('Thu 7:30 pmAEDT, 12 March');
    expect(screen.getByRole('heading', { name: 'How it works' })).toBeVisible();
    expect(text()).toContain('If you use all 18 clubs, you get them all back.');
    expect(text()).toContain('If none of the clubs you have left plays in a round, you stay in.');
    expect(screen.getByRole('link', { name: 'See Round 2 matches' })).toHaveAttribute(
      'href',
      '/tipping/gauntlet?season=2026&round=2'
    );
  });

  it('shows a later round read-only until the first pick is in', () => {
    render(<GauntletBoard view={view({ ...beforeRoundOne, phase: 'entry', pickerRound: 2 })} />);
    expect(text()).toContain('Make your Round 1 pick first. It is your entry.');
    expect(club(/Carlton/)).toBeDisabled();
    expect(screen.getByRole('link', { name: 'Back to Round 1' })).toBeVisible();
  });

  it('says you are in before Round 1 starts, with the pick still open', () => {
    render(<GauntletBoard view={view({ ...beforeRoundOne, pick: openPick, pickBy: null })} />);
    expect(text()).toContain('Your Round 1 pick is in.');
    expect(text()).toContain('Players in so far31');
    expect(text()).toContain('You can change it until 3:15 pm AEST on Sunday 19 April.');
    expect(screen.queryByRole('heading', { name: 'Still in' })).toBeNull();
  });

  it('asks for a pick, with used clubs closed and the pool beside it', () => {
    render(<GauntletBoard view={view()} />);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Pick before the last match starts at 5:10 pm AEST on Sunday 19 April, or you are out.'
    );
    expect(club(/Geelong/)).toBeDisabled();
    expect(club(/Geelong/)).toHaveTextContent('Used R5');
    expect(club(/Carlton/)).toHaveTextContent('#16 · 1–4');
    expect(club(/Carlton/)).toHaveTextContent('Home');
    expect(screen.getByLabelText('Carlton last 1: Loss')).toBeVisible();
    expect(screen.getAllByText('At MCG:')[0]).toBeVisible();
    expect(screen.getByRole('group', { name: /Carlton v Collingwood/ })).toBeVisible();
    expect(club(/Carlton/)).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('heading', { name: 'Still in' })).toBeVisible();
    expect(screen.getByRole('row', { name: /2 You 310/ })).toBeVisible();
  });

  it('counts the matches left when the round is under way, and lists the ones gone', () => {
    const matches = [
      match('Carlton', 'Collingwood', { started: true, score: { home: 83, away: 88 } }),
      match('Geelong', 'Western Bulldogs', { started: true }),
      ...MATCHES.slice(2),
    ];
    render(<GauntletBoard view={view({ roundUnderWay: true, shownRound: 6, matches })} />);
    expect(screen.getByRole('status')).toHaveTextContent(
      'Only 2 matches are left to pick from. Pick before the last one starts at 5:10 pm AEST on Sunday 19 April, or you are out.'
    );
    expect(screen.getByText('83–88')).toBeVisible();
    expect(screen.getByText('In play')).toBeVisible();
    expect(screen.queryByRole('button', { name: /Carlton/ })).toBeNull();
  });

  it('marks the pick that can still change', () => {
    render(<GauntletBoard view={view({ pick: openPick, pickBy: null })} />);
    expect(club(/Brisbane/)).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('status')).toHaveTextContent(
      'Brisbane picked for Round 6. You can change it until 3:15 pm AEST on Sunday 19 April.'
    );
  });

  it('marks only the match picked when a club plays twice in the round', () => {
    const replay = match('Brisbane', 'Gold Coast', { startTimeUtc: SUNDAY_LAST });
    render(<GauntletBoard view={view({ pick: openPick, matches: [...MATCHES, replay] })} />);
    expect(screen.getAllByRole('button', { pressed: true })).toHaveLength(1);
  });

  it('asks again when the match moved, without saying you would be out', () => {
    render(
      <GauntletBoard view={view({ pick: { ...openPick, startTimeUtc: null, outcome: 'moved' } })} />
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'Brisbane’s match moved to another round, so you have Brisbane back. Pick again before 5:10 pm AEST on Sunday 19 April.'
    );
    expect(text()).not.toContain('or you are out.');
  });

  it('picks ahead for a later round, with a link back', async () => {
    render(
      <GauntletBoard
        view={view({ pick: openPick, pickBy: null, pickerRound: 7, pickerNextRound: 8 })}
      />
    );
    expect(screen.getByRole('heading', { name: 'Round 7 pick' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Back to Round 6' })).toHaveAttribute(
      'href',
      '/tipping/gauntlet?season=2026'
    );
    expect(screen.getByRole('link', { name: 'See Round 8 matches' })).toHaveAttribute(
      'href',
      '/tipping/gauntlet?season=2026&round=8'
    );
    expect(club(/Brisbane/)).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(club(/Carlton/));
    await waitFor(() =>
      expect(savePick).toHaveBeenCalledWith(expect.objectContaining({ round: 7 }))
    );
  });
});

describe('GauntletBoard waiting on a late result', () => {
  const late = {
    homeTeam: 'Carlton',
    awayTeam: 'Collingwood',
    startTimeUtc: '2026-04-16T09:30:00.000Z',
  };
  const other = {
    homeTeam: 'Geelong',
    awayTeam: 'Sydney',
    startTimeUtc: '2026-04-18T09:30:00.000Z',
  };

  it.each(['in', 'out', 'closed'] as const)('names the match to a player who is %s', (phase) => {
    render(<GauntletBoard view={view({ phase, waitingOn: { round: 5, matches: [late] } })} />);
    expect(text()).toContain(
      'Carlton v Collingwood (Thursday 16 April) in Round 5 still has no result. Nobody can win the Gauntlet until that match has a result or is recorded as abandoned.'
    );
  });

  it('names every match when there are several, and none otherwise', () => {
    const { rerender } = render(
      <GauntletBoard view={view({ waitingOn: { round: 5, matches: [late, other] } })} />
    );
    expect(text()).toContain(
      'Carlton v Collingwood (Thursday 16 April) and Geelong v Sydney (Saturday 18 April) in Round 5 still have no results. Nobody can win the Gauntlet until those matches have results or are recorded as abandoned.'
    );
    rerender(<GauntletBoard view={view()} />);
    expect(text()).not.toContain('Nobody can win');
  });

  it('does not tell a player their match is on now when its result is late', () => {
    const pick = {
      club: 'Carlton',
      startTimeUtc: late.startTimeUtc,
      outcome: 'pending' as const,
      margin: null,
      resultLate: false,
    };
    const lastRound = {
      round: 24,
      pickerRound: 24,
      nextRound: null,
      pickBy: null,
      roundUnderWay: true,
      pick,
    };
    const { rerender } = render(<GauntletBoard view={view(lastRound)} />);
    expect(text()).toContain('Your match is on now.');
    expect(text()).toContain('In play at the MCG');
    rerender(<GauntletBoard view={view({ ...lastRound, pick: { ...pick, resultLate: true } })} />);
    expect(text()).toContain('Your match has no result yet.');
    expect(text()).toContain('The match has no result yet. Win or draw and you stay in.');
    expect(text()).not.toContain('on now');
    expect(text()).not.toContain('In play at');
    rerender(<GauntletCard card={view({ ...lastRound, pick: { ...pick, resultLate: true } })} />);
    expect(text()).toContain('Carlton is your Round 24 pick and the match has no result yet.');
  });
});

describe('GauntletBoard saving', () => {
  it('saves once however often the club is pressed, says so, and reloads', async () => {
    let finish: (value: unknown) => void = () => undefined;
    savePick.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    render(<GauntletBoard view={view()} />);
    fireEvent.click(club(/Carlton/));
    fireEvent.click(club(/Carlton/));
    fireEvent.click(club(/Collingwood/));
    expect(club(/Carlton/)).toHaveTextContent('Saving');
    expect(club(/Collingwood/)).toHaveAttribute('aria-disabled', 'true');
    finish({ ok: true, data: { saved: {} } });
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Carlton picked for Round 6. You can change it until 7:30 pm AEST on Thursday 16 April.'
      )
    );
    expect(savePick).toHaveBeenCalledTimes(1);
    expect(savePick).toHaveBeenCalledWith({
      season: 2026,
      round: 6,
      matchUid: 'Carlton-Collingwood',
      pickedClub: 'Carlton',
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('follows the reloaded view over what it saved', async () => {
    const { rerender } = render(<GauntletBoard view={view()} />);
    fireEvent.click(club(/Carlton/));
    await waitFor(() => expect(club(/Carlton/)).toHaveAttribute('aria-pressed', 'true'));
    rerender(<GauntletBoard view={view({ pick: openPick, pickBy: null })} />);
    expect(club(/Carlton/)).toHaveAttribute('aria-pressed', 'false');
    expect(club(/Brisbane/)).toHaveAttribute('aria-pressed', 'true');
  });

  it('keeps the reason for a failed save after reloading', async () => {
    savePick.mockResolvedValue({
      ok: false,
      error: 'That match has started.',
      code: 'match-locked',
    });
    const { rerender } = render(<GauntletBoard view={view()} />);
    fireEvent.click(club(/Carlton/));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Pick not saved. That match has started.'
    );
    expect(refresh).toHaveBeenCalledTimes(1);
    rerender(<GauntletBoard view={view()} />);
    expect(screen.getByRole('alert')).toBeVisible();
    expect(club(/Carlton/)).toHaveAttribute('aria-pressed', 'false');
  });

  it('asks for a name first and saves it before the pick', async () => {
    render(<GauntletBoard view={view({ needsName: true })} />);
    const field = screen.getByLabelText('Name other players will see');
    fireEvent.click(club(/Carlton/));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Enter a name of 2 to 60 characters'
    );
    await waitFor(() => expect(field).toHaveFocus());
    expect(savePick).not.toHaveBeenCalled();

    fireEvent.change(field, { target: { value: '  Sam B ' } });
    fireEvent.click(club(/Carlton/));
    await waitFor(() => expect(savePick).toHaveBeenCalledTimes(1));
    expect(saveName).toHaveBeenCalledWith('Sam B');
    expect(saveName.mock.invocationCallOrder[0]).toBeLessThan(savePick.mock.invocationCallOrder[0]);
  });

  it('sends no pick when the name was not saved', async () => {
    saveName.mockResolvedValue({ ok: false, error: 'Try again.' });
    render(<GauntletBoard view={view({ needsName: true })} />);
    fireEvent.change(screen.getByLabelText('Name other players will see'), {
      target: { value: 'Sam B' },
    });
    fireEvent.click(club(/Carlton/));
    expect(await screen.findByRole('alert')).toHaveTextContent('Name and pick not saved.');
    expect(savePick).not.toHaveBeenCalled();
  });

  it('shows the name field when the server refuses for want of a name', async () => {
    savePick.mockResolvedValue({ ok: false, error: 'Add a name.', code: 'name-required' });
    render(<GauntletBoard view={view()} />);
    expect(screen.queryByLabelText('Name other players will see')).toBeNull();
    fireEvent.click(club(/Carlton/));
    expect(await screen.findByLabelText(/Name other players will see/)).toBeVisible();
  });
});

describe('GauntletBoard following a round', () => {
  const live = view({
    roundUnderWay: true,
    shownRound: 6,
    stillIn: 17,
    pickBy: null,
    pick: { ...openPick, outcome: 'pending' },
    matches: MATCHES.map((option) => ({ ...option, started: option.homeTeam !== 'West Coast' })),
    players: [
      player('Rohan K', {
        pick: { club: 'Gold Coast', opponent: 'Essendon', outcome: 'won', margin: 9 },
      }),
      player('Priya N', { pick: 'hidden' }),
      player('Femi A', { pick: 'no-match' }),
      player('Vince L', {
        pick: { club: 'Geelong', opponent: 'Sydney', outcome: 'drew', margin: 0 },
      }),
      player('Robert A', {
        isYou: true,
        pick: { club: 'Brisbane', opponent: 'Melbourne', outcome: 'pending', margin: null },
      }),
    ],
    playersTotal: 5,
    outThisRound: [
      player('Darcy Q', {
        outRound: 6,
        pick: { club: 'St Kilda', opponent: 'Adelaide', outcome: 'lost', margin: 1 },
      }),
      player('Lou C', { outRound: 6, pick: 'missed' }),
    ],
    outThisRoundTotal: 2,
  });

  it('shows started picks with lettered results and gives nothing away about a hidden one', () => {
    render(<GauntletBoard view={live} />);
    expect(text()).toContain('2 players have gone out in Round 6 so far. Your match is on now.');
    expect(text()).toContain(
      'In play at the MCG, started 3:15 pm AEST. Win or draw and you stay in.'
    );
    expect(screen.getByRole('row', { name: /Rohan K GC W by 9/ })).toBeVisible();
    expect(screen.getByRole('row', { name: /Vince L GEE D draw/ })).toBeVisible();
    expect(screen.getByRole('row', { name: /Darcy Q STK L by 1/ })).toBeVisible();
    expect(screen.getByRole('row', { name: 'Priya N Hidden Yet to play 100' })).toBeVisible();
    expect(screen.getByRole('row', { name: 'Femi A No match Stays in 100' })).toBeVisible();
    expect(screen.getByRole('row', { name: 'Lou C No pick Out 100' })).toBeVisible();
    for (const header of screen.getAllByRole('columnheader')) {
      expect(header).toHaveAttribute('scope', 'col');
    }
  });

  it.each([
    ['won', 12, 'Brisbane won by 12 points. You stay in.'],
    ['drew', 0, 'The match was a draw. You stay in.'],
    ['void', null, 'The match was abandoned. You stay in and get Brisbane back.'],
    ['moved', null, 'It is too late to pick again, so you stay in and get Brisbane back.'],
  ] as const)('says how a %s pick went', (outcome, margin, expected) => {
    render(<GauntletBoard view={{ ...live, pick: { ...openPick, outcome, margin } }} />);
    expect(text()).toContain(expected);
  });

  it('says so when there is no club to pick', () => {
    render(<GauntletBoard view={{ ...live, pick: null }} />);
    expect(text()).toContain('You have no club to pick in Round 6, so you stay in.');
    expect(screen.queryByRole('heading', { name: 'Your pick' })).toBeNull();
  });

  it.each([
    [
      { round: 6, outcome: 'lost', club: 'Brisbane', opponent: 'Melbourne', margin: 2 },
      'You went out in Round 6. Melbourne beat Brisbane by 2.',
    ],
    [
      { round: 6, outcome: 'missed', club: null, opponent: null, margin: null },
      'You went out in Round 6. You did not make a pick before the last match started.',
    ],
  ] as const)('says how you went out', (out, expected) => {
    render(
      <GauntletBoard view={view({ phase: 'out', round: 7, pickBy: null, rank: null, out })} />
    );
    expect(text()).toContain(expected);
    expect(text()).toContain('The next one starts in Round 1 of 2027.');
    expect(screen.getByRole('columnheader', { name: 'Round 5 pick' })).toBeVisible();
  });

  it('sends someone who missed entries to the tip sheet', () => {
    render(
      <GauntletBoard view={view({ phase: 'closed', history: [], rank: null, pickBy: null })} />
    );
    expect(text()).toContain('Entries closed when Round 1 started on Thursday 12 March.');
    expect(text()).toContain('Next roundThu 7:30 pmAEST, 16 April');
    expect(screen.getByRole('link', { name: 'Enter my tips' })).toHaveAttribute(
      'href',
      '/tipping/play?season=2026'
    );
  });

  it('says so when nobody entered', () => {
    render(
      <GauntletBoard
        view={view({ phase: 'closed', entrants: 0, stillIn: 0, players: [], playersTotal: 0 })}
      />
    );
    expect(screen.getByRole('heading', { name: 'Nobody entered this Gauntlet' })).toBeVisible();
    expect(text()).not.toContain('of 0');
  });

  it('shows the rest of the players on request, and says when some are missing', () => {
    const players = Array.from({ length: 15 }, (_, index) =>
      player(`Player ${index + 1}`, { rank: index + 1 })
    );
    const { rerender } = render(<GauntletBoard view={view({ players, playersTotal: 15 })} />);
    expect(screen.queryByText('Player 11')).toBeNull();
    const toggle = screen.getByRole('button', { name: 'Show all 15' });
    fireEvent.click(toggle);
    expect(screen.getByText('Player 15')).toBeVisible();
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    rerender(<GauntletBoard view={view({ players, playersTotal: 1240 })} />);
    expect(screen.getByText('Showing 15 of 1,240 players.')).toBeVisible();
    fireEvent.click(toggle);
    expect(toggle).toHaveTextContent('Show first 15');
  });
});

describe('GauntletBoard while the result is confirmed', () => {
  it('says the round decided it, on the page and the card, with nothing left to pick', () => {
    const deciding = view({ phase: 'deciding', round: 12, players: [], leftAfter: [] });
    const text =
      'The Gauntlet finished in Round 12. The result is shown here after the next hourly results check.';
    const { rerender } = render(<GauntletBoard view={deciding} />);
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Still in' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /save|pick/i })).not.toBeInTheDocument();
    rerender(<GauntletCard card={deciding} />);
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it('still tells a player who is out when they went out', () => {
    const out = {
      round: 3,
      outcome: 'lost',
      club: 'Brisbane',
      opponent: 'Melbourne',
      margin: 2,
    } as const;
    const deciding = view({ phase: 'deciding', round: 12, players: [], leftAfter: [], out });
    const { rerender } = render(<GauntletBoard view={deciding} />);
    expect(screen.getByText(/You went out in Round 3\./)).toBeInTheDocument();
    rerender(<GauntletCard card={deciding} />);
    expect(screen.getByText(/You went out in Round 3\./)).toBeInTheDocument();
  });
});

describe('GauntletBoard finished', () => {
  it('keeps a winner whose account is gone, without promising their picks', () => {
    render(
      <GauntletBoard
        view={finished({ winners: [{ name: 'Deleted user', isYou: false }], winnerHistory: [] })}
      />
    );
    expect(screen.getByText('Deleted user won')).toBeInTheDocument();
    expect(screen.queryByText(/pick and margin/)).not.toBeInTheDocument();
  });

  const finished = (changes: Partial<GauntletResult>, more: Partial<GauntletView> = {}) =>
    view({ phase: 'finished', round: 13, pickBy: null, result: result(changes), ...more });
  const you = { name: 'Robert A', isYou: true };
  const priya = { name: 'Priya N', isYou: false };

  it('names the last player in and how the last one went out', () => {
    render(
      <GauntletBoard
        view={finished(
          {},
          {
            players: [
              player('Dani V', {
                pick: { club: 'Carlton', opponent: 'Geelong', outcome: 'won', margin: 5 },
              }),
              ...Array.from({ length: 13 }, (_, index) =>
                player(`Player ${index + 2}`, { rank: index + 2, outRound: 13 - index })
              ),
              player('Robert A', { rank: 15, isYou: true, outRound: 6 }),
            ],
            playersTotal: 15,
          }
        )}
      />
    );
    expect(text()).toContain('Dani V won');
    expect(text()).toContain(
      'Dani V was the last player in after Round 13. Tilly O went out when Melbourne beat Collingwood by 8. You went out in Round 6.'
    );
    expect(screen.getByRole('img', { name: '13 rounds survived' })).toBeVisible();
    const standings = screen.getByRole('table', { name: 'Final standings' });
    expect(within(standings).getByRole('row', { name: /1 Dani V Won/ })).toBeVisible();
    // Yours shows even though it is below the first eight.
    expect(within(standings).getByRole('row', { name: /15 You R6/ })).toBeVisible();
    expect(within(standings).queryByText('Player 9')).toBeNull();
  });

  it.each([
    [
      {
        how: 'margin',
        round: 12,
        winners: [you],
        contenders: 3,
        runnerUp: { name: 'Archie W', isYou: false, behind: 66 },
      },
      'The last 3 players all went out in Round 12, so the highest margin wins. You finished 66 points ahead of Archie W.',
    ],
    [
      { how: 'margin', round: 12, winners: [priya, you], contenders: 3 },
      'The last 3 players all went out in Round 12. You and Priya N finished level on margin, so you share the win.',
    ],
    [
      {
        how: 'season-end',
        round: 24,
        winners: [priya],
        contenders: 7,
        runnerUp: { name: 'Robert A', isYou: true, behind: 1 },
      },
      '7 players were still in after Round 24, the last round that counts, so the highest margin wins. Priya N finished one point ahead of you.',
    ],
  ] as const)('explains the win', (changes, expected) => {
    render(<GauntletBoard view={finished({ lastOut: null, ...changes })} />);
    expect(text()).toContain(expected);
  });

  it('tells the last player out that it was them', () => {
    const lastOut = { name: 'Robert A', isYou: true, club: null, opponent: null, margin: null };
    render(<GauntletBoard view={finished({ lastOut })} />);
    expect(text()).toContain('You went out without a pick.');
  });

  it('does not talk about other players when there was only one, even if they lost', () => {
    const winners = [{ name: 'Robert A', isYou: true }];
    render(
      <GauntletBoard
        view={finished({ how: 'margin', winners, contenders: 1, lastOut: null }, { entrants: 1 })}
      />
    );
    expect(text()).toContain('You were the last player in.');
    expect(text()).not.toContain('all went out');
  });

  it('counts the winners when too many share it to name', () => {
    const winners = ['A', 'B', 'C', 'D', 'E'].map((name) => ({ name, isYou: false }));
    render(
      <GauntletBoard view={finished({ how: 'margin', winners, contenders: 5, lastOut: null })} />
    );
    expect(text()).toContain('5 players won');
  });
});

describe('GauntletCard on the tip sheet', () => {
  it.each([
    [
      { phase: 'entry', pickBy: '2026-03-12T08:30:00.000Z', round: 1 },
      'Entries close at 7:30 pm AEDT on Thursday 12 March.',
      'Pick a club',
    ],
    [
      {},
      'Pick a club for Round 6 before 5:10 pm AEST on Sunday 19 April, or you are out.',
      'Pick a club',
    ],
    [
      { pick: openPick, pickBy: null },
      'Brisbane is your Round 6 pick. You can change it until 3:15 pm AEST on Sunday 19 April.',
      'Open the Gauntlet',
    ],
    [
      { phase: 'closed', pickBy: null },
      'Entries for 2026 have closed. 20 of 48 players are still in.',
      'Open the Gauntlet',
    ],
    [
      { phase: 'closed', pickBy: null, entrants: 1, stillIn: 1 },
      'Entries for 2026 have closed. Only one player entered.',
      'Open the Gauntlet',
    ],
    [
      { phase: 'finished', pickBy: null, winners: [{ name: 'Dani V', isYou: false }] },
      'Dani V won the 2026 Gauntlet.',
      'Open the Gauntlet',
    ],
  ] as const)('says what is true now', (changes, expected, action) => {
    render(<GauntletCard card={view(changes)} />);
    expect(text()).toContain(expected);
    expect(screen.getByRole('link', { name: action })).toHaveAttribute(
      'href',
      '/tipping/gauntlet?season=2026'
    );
  });
});
