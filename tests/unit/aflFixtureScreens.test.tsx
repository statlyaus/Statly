import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FixtureRoundList } from '@/components/aflFixture/FixtureRoundList';
import { RoundPicker } from '@/components/aflFixture/RoundPicker';
import { ScoreStrip } from '@/components/aflFixture/ScoreStrip';
import type { FixtureRoundView, MatchScore } from '@/lib/aflFixtureView';

// These screens show the visitor's own time. The tests are a visitor in Melbourne.
vi.mock('@/components/aflFixture/fixtureTime', async (original) => ({
  ...(await original<typeof import('@/components/aflFixture/fixtureTime')>()),
  useVisitorZone: () => 'Australia/Melbourne',
}));

const OPENER = '2027-03-17T08:30:00.000Z';
const round = (over: Partial<FixtureRoundView> = {}): FixtureRoundView => ({
  season: 2027,
  round: 1,
  timesSet: true,
  matches: [
    {
      matchUid: '2027-R1-SYD-GEE',
      homeTeam: 'Sydney',
      awayTeam: 'Geelong',
      venue: 'S.C.G.',
      startTimeUtc: OPENER,
      score: null,
    },
  ],
  ...over,
});
const LIVE: MatchScore = { state: 'live', homePoints: 40, awayPoints: 38, clock: 'Q3 17:49' };
const answer = (score: MatchScore) =>
  new Response(JSON.stringify({ scores: { '2027-R1-SYD-GEE': score } }));

const at = (iso: string) => vi.setSystemTime(new Date(iso));
const settle = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));
const fetchMock = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup();
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('prints every match and every round, on more rows where one is too narrow', () => {
  at('2026-12-26T12:00:00Z');
  render(<ScoreStrip fixture={{ season: 2027, preseason: true, rounds: [round()] }} />);
  render(<RoundPicker rounds={[{ round: 1, finalsWeek: null }]} selected={1} />);
  for (const list of screen.getAllByRole('list')) expect(list).toHaveClass('print:flex-wrap');
});

describe('the home page fixture', () => {
  it('counts down to the season and asks for no scores before the first bounce', async () => {
    at('2026-12-26T12:00:00Z');
    render(<ScoreStrip fixture={{ season: 2027, preseason: true, rounds: [round()] }} />);
    await settle(120_000);
    expect(screen.getByRole('link', { name: /Full fixture/ })).toHaveAttribute(
      'href',
      '/fixture?round=1'
    );
    expect(screen.getByText('81 days to go')).toBeVisible();
    expect(screen.getByRole('listitem')).toHaveTextContent(/^Wed 17 Mar\s*SYD\s*GEE$/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('moves to the next round when a cached page outlives the first', async () => {
    at('2027-03-24T00:00:00Z');
    const second = round({ round: 2 });
    render(
      <ScoreStrip
        fixture={{
          season: 2027,
          preseason: true,
          rounds: [
            round(),
            {
              ...second,
              matches: [
                { ...second.matches[0], matchUid: 'x', startTimeUtc: '2027-03-25T08:30:00Z' },
              ],
            },
          ],
        }}
      />
    );
    await settle();
    expect(screen.getByRole('link', { name: /Full fixture/ })).toHaveAttribute(
      'href',
      '/fixture?round=2'
    );
    expect(screen.queryByText(/to go/)).toBeNull();
    expect(screen.getByRole('listitem')).toHaveTextContent(/Thu 7:30 pm/);
  });
});

it("says the times are Melbourne's in the week before the season", async () => {
  at('2027-03-15T00:00:00Z');
  render(<ScoreStrip fixture={{ season: 2027, preseason: true, rounds: [round()] }} />);
  await settle();
  expect(screen.getByRole('listitem')).toHaveTextContent(/^Wed 7:30 pm/);
  expect(screen.getByText('2 days to go')).toBeVisible();
  expect(screen.getByText('Melbourne time')).toBeVisible();
});

it('puts matches being played first in the strip, then those to come, then results', async () => {
  at('2027-03-17T10:00:00Z');
  fetchMock.mockImplementation(async () => answer(LIVE));
  const live = round().matches[0];
  const final: MatchScore = { state: 'final', homePoints: 81, awayPoints: 80, clock: null };
  const matches = [
    {
      ...live,
      matchUid: 'over',
      homeTeam: 'Hawthorn',
      startTimeUtc: '2027-03-16T08:30:00Z',
      score: final,
    },
    live,
    { ...live, matchUid: 'next', homeTeam: 'Carlton', startTimeUtc: '2027-03-18T08:30:00Z' },
  ];
  render(
    <ScoreStrip fixture={{ season: 2027, preseason: false, rounds: [{ ...round(), matches }] }} />
  );
  await settle();
  const cells = screen.getAllByRole('listitem').map((cell) => cell.textContent);
  expect(cells[0]).toMatch(/LiveQ3 17:49SYD40GEE38/);
  expect(cells[1]).toMatch(/Thu 7:30 pmCAR/);
  expect(cells[2]).toMatch(/Full timeHAW81/);
});

describe('a round on the fixture page', () => {
  it('shows the live score, then says it is delayed once answers stop', async () => {
    at('2027-03-17T10:00:00Z');
    fetchMock.mockImplementation(async () => answer(LIVE));
    const view = round();
    render(<FixtureRoundList round={view} />);
    await settle();
    const row = screen.getByRole('listitem');
    expect(within(row).getByText('40')).toBeVisible();
    expect(within(row).getByText('Live')).toBeVisible();
    expect(row).toHaveTextContent('Q3 17:49');

    fetchMock.mockRejectedValue(new Error('offline'));
    await settle(240_000);
    expect(within(row).getByText('Score delayed')).toBeVisible();
    expect(within(row).getByText('Last at')).toBeVisible();
    expect(row).toHaveTextContent('Q3 17:49');
    expect(within(row).queryByText('Live')).toBeNull();
  });

  it('shows goals and behinds on the scoreboard when the feed gives them', async () => {
    at('2027-03-17T10:00:00Z');
    fetchMock.mockImplementation(async () => answer({ ...LIVE, goals: { home: 6, away: 5 } }));
    render(<FixtureRoundList round={round()} />);
    await settle();
    expect(screen.getByRole('listitem')).toHaveTextContent(/6\.4.*5\.8/);
  });

  it('stops calling a score live when answers leave the match out', async () => {
    at('2027-03-17T10:00:00Z');
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ scores: {} })));
    const view = round();
    const embedded = { ...view, matches: [{ ...view.matches[0], score: LIVE }] };
    render(<FixtureRoundList round={embedded} />);
    await settle(240_000);
    expect(fetchMock.mock.calls.length).toBeGreaterThan(5);
    expect(screen.queryByText('Live')).toBeNull();
    expect(screen.getByText(/Score delayed/)).toBeVisible();
  });

  it('shows the official result over a live score heard earlier', async () => {
    at('2027-03-17T10:00:00Z');
    fetchMock.mockImplementation(async () => answer(LIVE));
    const view = round();
    const { rerender } = render(<FixtureRoundList round={view} />);
    await settle();
    expect(screen.getByText('40')).toBeVisible();
    const final: MatchScore = { state: 'final', homePoints: 90, awayPoints: 91, clock: null };
    rerender(
      <FixtureRoundList round={{ ...view, matches: [{ ...view.matches[0], score: final }] }} />
    );
    await settle();
    expect(screen.getByText('90')).toBeVisible();
    expect(screen.queryByText('40')).toBeNull();
  });

  it('asks once for the result of a match that finished since the page was built', async () => {
    at('2027-03-18T00:00:00Z');
    const final: MatchScore = { state: 'final', homePoints: 81, awayPoints: 80, clock: null };
    fetchMock.mockImplementation(async () => answer(final));
    render(<FixtureRoundList round={round()} />);
    await settle(300_000);
    expect(screen.getByRole('listitem')).toHaveTextContent('Full time, SCG');
    expect(screen.getByText('81')).toBeVisible();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('moves an unfinished score down to its day once the match must be over', async () => {
    at('2027-03-17T13:00:00Z');
    const view = round();
    const delayed: MatchScore = { ...LIVE, state: 'delayed' };
    fetchMock.mockImplementation(async () => answer(delayed));
    render(
      <FixtureRoundList round={{ ...view, matches: [{ ...view.matches[0], score: delayed }] }} />
    );
    await settle();
    expect(screen.queryByRole('region', { name: 'Being played now' })).toBeNull();
    expect(screen.getByRole('listitem')).toHaveTextContent('Score delayed, last at Q3 17:49, SCG');
  });

  it('says a match has started when there is no score for it', async () => {
    at('2027-03-17T10:00:00Z');
    fetchMock.mockImplementation(async () => new Response(JSON.stringify({ scores: {} })));
    render(<FixtureRoundList round={round()} />);
    await settle();
    expect(screen.getByText('Started')).toBeVisible();
  });

  it('gives no day or time for a round the AFL has not timed', async () => {
    at('2026-12-26T12:00:00Z');
    render(<FixtureRoundList round={round({ timesSet: false })} />);
    await settle();
    expect(screen.getByRole('heading', { name: 'Days and times not set yet' })).toBeVisible();
    expect(screen.queryByText(/7:30/)).toBeNull();
  });
});
