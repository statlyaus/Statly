import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ClubSeasonList } from '@/components/aflFixture/ClubSeasonList';
import { FixtureControls } from '@/components/aflFixture/FixtureControls';
import { FixtureRoundList } from '@/components/aflFixture/FixtureRoundList';
import { matchHref, matchUidFromSlug } from '@/components/aflFixture/fixtureLinks';
import { matchCountdown, zoneLabel } from '@/components/aflFixture/fixtureTime';
import { MatchScoreboard } from '@/components/aflFixture/MatchScoreboard';
import { PastMatchList } from '@/components/aflFixture/PastMatchList';
import { roundName } from '@/components/aflFixture/roundNames';
import { ScoreStrip } from '@/components/aflFixture/ScoreStrip';
import { aflCalendarFile } from '@/lib/aflCalendarFile';
import type { FixtureMatchView, MatchScore } from '@/lib/aflFixtureView';
import { NO_TIMELINE, type ScoreTimeline } from '@/lib/aflScoreTimeline';
import { matchStats } from '@/lib/aflMatchStats';

const START = '2027-03-17T08:30:00.000Z';
const MELBOURNE = 'Australia/Melbourne';
const match: FixtureMatchView = {
  matchUid: '2027-R1-SYD-GEE',
  homeTeam: 'Sydney',
  awayTeam: 'Geelong',
  venue: 'S.C.G.',
  startTimeUtc: START,
  score: null,
};
const other: FixtureMatchView = {
  ...match,
  matchUid: '2027-R1-HAW-CAR',
  homeTeam: 'Hawthorn',
  awayTeam: 'Carlton',
  startTimeUtc: '2027-03-16T08:30:00.000Z',
};
const LIVE: MatchScore = { state: 'live', homePoints: 40, awayPoints: 38, clock: 'Q3 17:49' };
const FINAL: MatchScore = { state: 'final', homePoints: 84, awayPoints: 79, clock: null };

let scores: Record<string, MatchScore> = {};
const change = (
  percentComplete: number,
  homePoints: number,
  awayPoints: number,
  clock: string
) => ({
  homePoints,
  awayPoints,
  homeGoals: null,
  awayGoals: null,
  clock,
  percentComplete,
});
const TIMELINE: ScoreTimeline = {
  changes: [
    change(1, 0, 0, 'Q1 0:10'),
    change(20, 6, 0, 'Q1 24:00'),
    change(25, 6, 0, 'Quarter Time'),
    change(35, 6, 6, 'Q2 9:00'),
    change(40, 6, 7, 'Q2 18:00'),
    change(50, 6, 7, 'Q3 0:01'),
    change(75, 6, 7, 'Q4 0:01'),
    change(80, 12, 7, 'Q4 5:00'),
    change(90, 13, 7, 'Q4 19:00'),
  ],
  percentComplete: 95,
};
let timeline: ScoreTimeline = NO_TIMELINE;
const settle = () => act(() => vi.advanceTimersByTimeAsync(0));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2027-03-17T10:00:00Z'));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => Response.json(url === '/api/afl-scores' ? { scores } : timeline))
  );
});
afterEach(() => {
  cleanup();
  window.localStorage.clear();
  scores = {};
  timeline = NO_TIMELINE;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const scoreboard = (over: Partial<FixtureMatchView> = {}) => (
  <MatchScoreboard
    match={{ ...match, ...over }}
    round={1}
    timesSet
    timeline={timeline}
    afterMatch={<p>Team stats</p>}
  />
);

describe('a match address', () => {
  it('names one match, and nothing else', () => {
    expect(matchHref(match.matchUid)).toBe('/fixture/2027-r1-syd-gee');
    expect(matchUidFromSlug('2027-r1-syd-gee')).toBe('2027-R1-SYD-GEE');
    for (const slug of ['ladder', '2027-R1-SYD-GEE', "2027-r1-syd-gee'", '2027-r1-syd']) {
      expect(matchUidFromSlug(slug)).toBeNull();
    }
  });
});

describe('the countdown to a match', () => {
  it.each([
    ['2026-12-26T12:00:00Z', '81 days to go'],
    ['2027-03-16T08:00:00Z', 'Starts tomorrow'],
    ['2027-03-17T05:18:00Z', 'Starts in 3h 12m'],
    ['2027-03-17T08:20:00Z', 'Starts in 10m'],
    ['2027-03-17T08:30:00Z', null],
  ])('at %s says %s', (now, text) => {
    expect(matchCountdown(START, Date.parse(now), MELBOURNE)).toBe(text);
  });

  it('names a time zone by its city', () => {
    expect(zoneLabel('Australia/Perth')).toBe('Perth time');
    expect(zoneLabel('America/New_York')).toBe('New York time');
  });
});

describe('a match page', () => {
  it('keeps the live score in the browser tab', async () => {
    scores = { [match.matchUid]: LIVE };
    document.title = 'Sydney v Geelong';
    const { unmount } = render(scoreboard());
    await settle();
    expect(document.title).toBe('SYD 40–38 GEE, Q3 17:49');
    // Next.js writes the page's title late on load, and the next page's before this one is gone.
    document.title = 'AFL ladder';
    await settle();
    expect(document.title).toBe('SYD 40–38 GEE, Q3 17:49');
    unmount();
    expect(document.title).toBe('AFL ladder');
  });

  it('offers a tip and a calendar event only before the bounce', async () => {
    vi.setSystemTime(new Date('2027-03-15T00:00:00Z'));
    const { rerender } = render(scoreboard());
    await settle();
    expect(screen.getByRole('link', { name: 'Tip this match' })).toHaveAttribute(
      'href',
      expect.stringMatching(/\/tipping\/play\?round=1$/)
    );
    expect(screen.getByRole('link', { name: 'Add to calendar' })).toHaveAttribute(
      'href',
      '/fixture/2027-r1-syd-gee/calendar.ics'
    );
    rerender(scoreboard({ score: FINAL }));
    expect(screen.queryByRole('link', { name: 'Tip this match' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Add to calendar' })).toBeNull();
  });

  it('keeps the score, its stats and the tab quiet until a visitor who hides scores asks', async () => {
    window.localStorage.setItem('statly.hideAflScores', 'yes');
    scores = { [match.matchUid]: LIVE };
    document.title = 'Sydney v Geelong';
    render(scoreboard());
    await settle();
    expect(document.title).toBe('Sydney v Geelong');
    expect(screen.queryByText('40')).toBeNull();
    expect(screen.queryByText('Team stats')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show score' }));
    expect(screen.getByText('40')).toBeVisible();
    expect(screen.getByText('Team stats')).toBeVisible();
  });
});

describe('the score worm on a match page', () => {
  const over: MatchScore = { ...FINAL, homePoints: 13, awayPoints: 7 };

  it('gives the score at any moment to a keyboard or screen reader, and each quarter in a table', async () => {
    timeline = TIMELINE;
    render(scoreboard({ score: over }));
    await settle();
    expect(screen.getByText('Sydney led by up to 6, Geelong by up to 1')).toBeVisible();
    const slider = screen.getByRole('slider', { name: 'Score through the match' });
    fireEvent.change(slider, { target: { value: '45' } });
    expect(slider).toHaveAttribute('aria-valuetext', 'Q2 18:00. Sydney 6, Geelong 7. Geelong by 1');
    const cells = screen.getAllByRole('row').map((row) => row.textContent);
    expect(cells).toEqual(['ClubQTHT3QTFT', 'Sydney66613', 'Geelong0777']);
  });

  it('asks for the changes again when the score moves on', async () => {
    timeline = TIMELINE;
    scores = { [match.matchUid]: LIVE };
    render(scoreboard({ score: { ...LIVE, homePoints: 13, awayPoints: 7 } }));
    await settle();
    expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toContain(
      '/api/afl-scores/2027-r1-syd-gee'
    );
  });

  it('is held back with the score, and left out when nothing was recorded', async () => {
    const { unmount } = render(scoreboard({ score: over }));
    await settle();
    expect(screen.queryByRole('slider')).toBeNull();
    unmount();
    window.localStorage.setItem('statly.hideAflScores', 'yes');
    timeline = TIMELINE;
    render(scoreboard({ score: over }));
    await settle();
    expect(screen.queryByRole('slider')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show score' }));
    expect(screen.getByRole('slider')).toBeInTheDocument();
  });
});

describe('hidden scores', () => {
  it('leaves no points in the round, the strip or a club season', async () => {
    window.localStorage.setItem('statly.hideAflScores', 'yes');
    scores = { [match.matchUid]: LIVE };
    const matches = [match, { ...other, score: FINAL }];
    const round = { season: 2027, round: 1, timesSet: true, matches };
    const { container } = render(
      <>
        <FixtureRoundList round={round} />
        <ScoreStrip fixture={{ season: 2027, preseason: false, rounds: [round] }} />
        <ClubSeasonList
          club="Hawthorn"
          matches={[
            {
              ...other,
              score: FINAL,
              round: 1,
              finalsWeek: null,
              timesSet: true,
              lastUpdatedAt: new Date(0),
            },
          ]}
        />
      </>
    );
    await settle();
    expect(container.textContent).not.toMatch(/40|38|84|79/);
    expect(screen.getAllByText(/Full time/).length).toBeGreaterThan(0);
  });

  it('names a final, not its round number', () => {
    const final = {
      matchUid: '2026-R27-GEE-SYD',
      season: 2026,
      round: 27,
      finalsWeek: 3,
      homeTeam: 'Geelong',
      awayTeam: 'Sydney',
      homePoints: 101,
      awayPoints: 89,
      venue: 'M.C.G.',
    };
    render(<PastMatchList club="Geelong" matches={[final]} />);
    expect(screen.getByText('Preliminary final 2026, MCG')).toBeVisible();
    expect(roundName(final)).toBe('Preliminary finals');
    expect(roundName({ round: 27, finalsWeek: null })).toBe('Round 27');
  });

  it('leaves no result in form or recent meetings', () => {
    const past = {
      matchUid: '2026-R4-GEE-SYD',
      season: 2026,
      round: 4,
      finalsWeek: null,
      homeTeam: 'Geelong',
      awayTeam: 'Sydney',
      homePoints: 101,
      awayPoints: 89,
      venue: 'M.C.G.',
    };
    const lists = (
      <>
        <PastMatchList club="Geelong" matches={[past]} />
        <PastMatchList
          club="Sydney"
          matches={[past, { ...past, matchUid: 'x', venue: null }]}
          meetings
        />
      </>
    );
    const { container, unmount } = render(lists);
    expect(container).toHaveTextContent('Geelong by 12');
    // The match the fixture does not list has no page to open.
    expect(screen.getAllByRole('link')).toHaveLength(2);
    unmount();
    window.localStorage.setItem('statly.hideAflScores', 'yes');
    const hidden = render(lists).container;
    expect(hidden.textContent).not.toMatch(/101|89|by 12|Won/);
    expect(hidden).toHaveTextContent('Geelong v Sydney');
  });

  it('is switched from the fixture page', () => {
    render(<FixtureControls clubs={['Geelong', 'Sydney']} />);
    fireEvent.click(screen.getByRole('button', { name: 'Hide scores' }));
    expect(screen.getByRole('button', { name: 'Show scores' })).toBeVisible();
    expect(window.localStorage.getItem('statly.hideAflScores')).toBe('yes');
  });
});

describe('a chosen club', () => {
  it('leads the home strip whatever else is on', async () => {
    window.localStorage.setItem('statly.aflClub', 'Carlton');
    scores = { [match.matchUid]: LIVE };
    const matches = [match, { ...other, score: FINAL }];
    render(
      <ScoreStrip
        fixture={{
          season: 2027,
          preseason: false,
          rounds: [{ season: 2027, round: 1, timesSet: true, matches }],
        }}
      />
    );
    await settle();
    expect(screen.getAllByRole('listitem')[0]).toHaveTextContent('CAR');
  });
});

describe('the calendar file', () => {
  it('gives each match a stable id, a place and a page', () => {
    const file = aflCalendarFile('Sydney matches', [
      {
        ...match,
        startTimeUtc: new Date(START),
        lastUpdatedAt: new Date('2026-12-01T00:00:00Z'),
        url: 'https://statly.com.au/fixture/2027-r1-syd-gee',
      },
    ]);
    expect(file.split('\r\n')).toEqual(
      expect.arrayContaining([
        'UID:2027-R1-SYD-GEE@statly.com.au',
        'DTSTART:20270317T083000Z',
        'DTEND:20270317T111000Z',
        'SUMMARY:Sydney v Geelong',
        'LOCATION:SCG',
      ])
    );
  });
});

describe('match stats', () => {
  const row = (playerName: string, teamAbbr: string, stats: Record<string, number>) => ({
    playerName,
    teamAbbr,
    stats,
  });

  it('adds up both clubs and names everyone level on top', () => {
    const stats = matchStats(
      [
        row('A', 'SYD', { disposals: 30, goals: 2 }),
        row('B', 'SYD', { disposals: 10, tackles: 4 }),
        row('C', 'GEE', { disposals: 30 }),
      ],
      'SYD',
      'GEE'
    );
    // Geelong has no tackle figures, so tackles are left out of the comparison.
    expect(stats?.teams).toEqual([{ label: 'Disposals', home: 40, away: 30 }]);
    expect(stats?.leaders.find(({ label }) => label === 'Disposals')?.players).toHaveLength(2);
  });

  it('is nothing until both clubs have figures', () => {
    expect(matchStats([row('A', 'SYD', { disposals: 30 })], 'SYD', 'GEE')).toBeNull();
  });
});
