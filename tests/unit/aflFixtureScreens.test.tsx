import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FixtureRoundList } from '@/components/aflFixture/FixtureRoundList';
import { UpcomingFixtureStrip } from '@/components/aflFixture/UpcomingFixtureStrip';
import type { FixtureRoundView, MatchScore } from '@/lib/aflFixtureView';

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

describe('the home page fixture', () => {
  it('counts down to the season and asks for no scores before the first bounce', async () => {
    at('2026-12-26T12:00:00Z');
    render(<UpcomingFixtureStrip fixture={{ season: 2027, preseason: true, rounds: [round()] }} />);
    await settle(120_000);
    expect(screen.getByRole('heading', { name: 'Round 1' })).toBeVisible();
    expect(
      screen.getByText('The 2027 season starts on Wednesday 17 March. 81 days to go.')
    ).toBeVisible();
    expect(screen.getByRole('listitem')).toHaveTextContent(/SYD\s*v\s*GEE\s*Wed,? 17 Mar,? 7:30/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('moves to the next round when a cached page outlives the first', async () => {
    at('2027-03-24T00:00:00Z');
    const second = round({ round: 2 });
    render(
      <UpcomingFixtureStrip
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
    expect(screen.getByRole('heading', { name: 'Round 2' })).toBeVisible();
    expect(screen.queryByText(/season starts/)).toBeNull();
  });
});

it('keeps the last matches on phones once a round is over', async () => {
  at('2027-03-17T20:00:00Z');
  fetchMock.mockImplementation(async () => answer(LIVE));
  render(<UpcomingFixtureStrip fixture={{ season: 2027, preseason: false, rounds: [round()] }} />);
  await settle();
  expect(screen.getByRole('listitem')).not.toHaveClass('max-sm:hidden');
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
    expect(within(row).getByText('Q3 17:49')).toBeVisible();

    fetchMock.mockRejectedValue(new Error('offline'));
    await settle(240_000);
    expect(within(row).getByText('Score delayed, last at Q3 17:49')).toBeVisible();
    expect(within(row).queryByText('Live')).toBeNull();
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
    expect(screen.getByText('Full time')).toBeVisible();
    expect(screen.getByText('81')).toBeVisible();
    expect(fetchMock).toHaveBeenCalledTimes(1);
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
