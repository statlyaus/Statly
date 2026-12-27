import { describe, expect, it } from 'vitest';

import {
  buildRoundMatchIntel,
  computeLadderStandings,
  type HistoricalMatchResult,
} from './matchIntel';

const HISTORY: HistoricalMatchResult[] = [
  {
    season: 2025,
    round: 10,
    matchUid: '2025-R10-SYD-GEE',
    homeClub: 'Sydney',
    awayClub: 'Geelong',
    homePoints: 102,
    awayPoints: 88,
    status: 'FINAL',
    venue: 'S.C.G.',
  },
  {
    season: 2026,
    round: 1,
    matchUid: '2026-R1-SYD-GEE',
    homeClub: 'Sydney',
    awayClub: 'Geelong',
    homePoints: 94,
    awayPoints: 80,
    status: 'FINAL',
    venue: 'S.C.G.',
  },
  {
    season: 2026,
    round: 2,
    matchUid: '2026-R2-GEE-COL',
    homeClub: 'Geelong',
    awayClub: 'Collingwood',
    homePoints: 110,
    awayPoints: 70,
    status: 'FINAL',
    venue: 'Kardinia Park',
  },
  {
    season: 2026,
    round: 2,
    matchUid: '2026-R2-SYD-COL',
    homeClub: 'Sydney',
    awayClub: 'Collingwood',
    homePoints: 85,
    awayPoints: 90,
    status: 'FINAL',
    venue: 'S.C.G.',
  },
];

describe('matchIntel', () => {
  it('falls back to previous season ladder when target season has no final results yet', () => {
    const intel = buildRoundMatchIntel({
      season: 2027,
      matches: [
        {
          matchUid: '2027-R1-SYD-GEE',
          homeTeam: 'Sydney',
          awayTeam: 'Geelong',
          venue: 'S.C.G.',
        },
      ],
      history: HISTORY,
    });

    const match = intel.get('2027-R1-SYD-GEE');
    expect(match).toBeDefined();
    expect(match?.homeLadder?.ladderSeason).toBe(2026);
    expect(match?.awayLadder?.ladderSeason).toBe(2026);
    // Geelong (1W 1L, 190/164 = 115.9%) ranks ahead of Sydney (1W 1L, 179/170 = 105.3%)
    expect(match?.awayLadder?.rank).toBe(1);
    expect(match?.homeLadder?.rank).toBe(2);
    expect(match?.homeForm.map((f) => f.result)).toEqual(['W', 'W', 'L']);
    expect(match?.awayForm.map((f) => f.result)).toEqual(['L', 'L', 'W']);
    expect(match?.h2h).toMatchObject({
      homeWins: 2,
      awayWins: 0,
      draws: 0,
      total: 2,
      lastMeeting: { season: 2026, round: 1, winner: 'Sydney', margin: 14 },
    });
    expect(match?.homeVenueRecord).toMatchObject({
      venue: 'S.C.G.',
      wins: 2,
      losses: 1,
      draws: 0,
      played: 3,
    });
  });

  it('ranks clubs level to one decimal place by their exact percentage, and leaves finals out', () => {
    const game = (homeClub: string, homePoints: number, final = false) => ({
      season: 2027,
      round: final ? 24 : 1,
      matchUid: `2027-${homeClub}-${final}`,
      homeClub,
      awayClub: `${homeClub} opponent`,
      homePoints,
      awayPoints: 5000,
      venue: null,
      venueKey: '',
      finalsWeek: final ? 1 : null,
    });
    // 104.32% and 104.34% both read 104.3.
    const ladder = computeLadderStandings(
      [game('Adelaide', 5216), game('Sydney', 5217), game('Adelaide', 9000, true)],
      2027
    );
    expect(ladder.get('Sydney')).toMatchObject({ rank: 1, percentage: 104.3 });
    expect(ladder.get('Adelaide')).toMatchObject({ rank: 2, percentage: 104.3, played: 1 });
  });

  it('ranks teams by premiership points then percentage', () => {
    const ladder = computeLadderStandings(
      [
        {
          season: 2027,
          round: 1,
          matchUid: '2027-R1-CAR-RIC',
          homeClub: 'Carlton',
          awayClub: 'Richmond',
          homePoints: 100,
          awayPoints: 50,
          venue: 'MCG',
          venueKey: 'mcg',
          finalsWeek: null,
        },
        {
          season: 2027,
          round: 1,
          matchUid: '2027-R1-SYD-GEE',
          homeClub: 'Sydney',
          awayClub: 'Geelong',
          homePoints: 80,
          awayPoints: 70,
          venue: 'SCG',
          venueKey: 'scg',
          finalsWeek: null,
        },
      ],
      2027
    );

    expect(ladder.get('Carlton')?.rank).toBe(1);
    expect(ladder.get('Sydney')?.rank).toBe(2);
    expect(ladder.get('Geelong')?.rank).toBe(3);
    expect(ladder.get('Richmond')?.rank).toBe(4);
  });
});
