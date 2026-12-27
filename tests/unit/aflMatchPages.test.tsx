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
import { ScoreStrip } from '@/components/aflFixture/ScoreStrip';
import { aflCalendarFile } from '@/lib/aflCalendarFile';
import type { FixtureMatchView, MatchScore } from '@/lib/aflFixtureView';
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
const settle = () => act(() => vi.advanceTimersByTimeAsync(0));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2027-03-17T10:00:00Z'));
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify({ scores })))
  );
});
afterEach(() => {
  cleanup();
  window.localStorage.clear();
  scores = {};
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const scoreboard = (over: Partial<FixtureMatchView> = {}) => (
  <MatchScoreboard
    match={{ ...match, ...over }}
    round={1}
    timesSet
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
            { ...other, score: FINAL, round: 1, timesSet: true, lastUpdatedAt: new Date(0) },
          ]}
        />
      </>
    );
    await settle();
    expect(container.textContent).not.toMatch(/40|38|84|79/);
    expect(screen.getAllByText(/Full time/).length).toBeGreaterThan(0);
  });

  it('leaves no result in form or recent meetings', () => {
    const past = {
      matchUid: '2026-R4-GEE-SYD',
      season: 2026,
      round: 4,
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
