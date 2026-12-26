import { describe, expect, it } from 'vitest';

import type { DraftPlayer } from '@/types/draft';

import {
  computeByeStackWarningsForPlayers,
  computePositionalVorpMap,
  countDraftedByLine,
  formatByeRoundsBadge,
  formatInjurySummary,
  matchesByeRoundFilter,
} from './positionalVorp';

function makeScoredPlayer(
  id: string,
  position: string,
  statlyZScore: number,
  extra: Partial<DraftPlayer> = {}
): DraftPlayer {
  return {
    id,
    name: extra.name ?? id,
    club: extra.club ?? 'Collingwood',
    position,
    isAvailable: true,
    gamesPlayed: extra.gamesPlayed ?? 20,
    statlyZScore,
    ...extra,
  };
}

describe('positionalVorp', () => {
  it('scores scarce positions higher over starter replacement and credits DPP players with their scarcest line', () => {
    // 2-team league starting 1 RUC (2 starters -> #3 RUC is replacement) and 2 MID (4 starters -> #5 MID is replacement)
    const players: DraftPlayer[] = [
      makeScoredPlayer('mid-1', 'MID', 3.0, { adp: 1.5 }),
      makeScoredPlayer('mid-2', 'MID', 2.5, { adp: 3.0 }),
      makeScoredPlayer('mid-3', 'MID', 2.2, { adp: 4.0 }),
      makeScoredPlayer('mid-4', 'MID', 2.0, { adp: 5.0 }),
      makeScoredPlayer('mid-rep', 'MID', 1.8, { adp: 8.0 }), // #5 MID replacement = +1.80 Z
      makeScoredPlayer('ruc-1', 'RUC', 2.5, { adp: 10.0 }), // Same raw Z as mid-2 (+2.50), much scarcer replacement!
      makeScoredPlayer('dpp-ruc-mid', 'RUC/MID', 1.9, { adp: 18.0 }), // #2 RUC starter, eligible for RUC & MID
      makeScoredPlayer('ruc-rep', 'RUC', -0.6, { adp: 22.0 }), // #3 RUC replacement = -0.60 Z
      makeScoredPlayer('rookie-0gp', 'RUC', 0, { gamesPlayed: 0, adp: 40.0 }),
    ];

    const vorpMap = computePositionalVorpMap(players, {
      teamCount: 2,
      positionLimits: { DEF: 1, MID: 2, RUC: 1, FWD: 1 },
    });

    // mid-2 (+2.5 Z) vs #5 MID (dpp-ruc-mid is #5 MID at +1.9 Z!) -> wait: MIDs are mid-1(3.0), mid-2(2.5), mid-3(2.2), mid-4(2.0), dpp-ruc-mid(1.9), mid-rep(1.8) -> #5 MID is +1.90 Z -> 2.5 - 1.9 = +0.60 VORP!
    expect(vorpMap.get('mid-2')).toMatchObject({
      vorpScore: 0.6,
      vorpPosition: 'MID',
    });

    // ruc-1 (+2.5 Z) vs #3 RUC (-0.6 Z) -> +3.10 VORP at RUC, and ranked top-3 in Z vs ADP 10.0 -> positive steal delta!
    const ruc1 = vorpMap.get('ruc-1')!;
    expect(ruc1.vorpScore).toBe(3.1);
    expect(ruc1.vorpPosition).toBe('RUC');
    expect(ruc1.adpValueDelta).toBeGreaterThan(5);

    // DPP RUC/MID (+1.9 Z): +2.50 VORP at RUC (1.9 - (-0.6)) vs 0.00 at MID (1.9 - 1.9)
    const dpp = vorpMap.get('dpp-ruc-mid')!;
    expect(dpp.vorpPosition).toBe('RUC');
    expect(dpp.vorpScore).toBe(2.5);

    expect(vorpMap.get('rookie-0gp')).toBeUndefined();
  });

  it('keeps the replacement baseline at the real last starter once starters are drafted', () => {
    // 2 teams x 1 RUC = 2 starters. Two RUCs already drafted, so the best remaining RUC is replacement.
    const remaining: DraftPlayer[] = [
      makeScoredPlayer('ruc-a', 'RUC', 1.0),
      makeScoredPlayer('ruc-b', 'RUC', 0.4),
      makeScoredPlayer('ruc-c', 'RUC', -0.2),
    ];
    const vorpMap = computePositionalVorpMap(remaining, {
      teamCount: 2,
      positionLimits: { DEF: 1, MID: 1, RUC: 1, FWD: 1 },
      draftedCountByLine: countDraftedByLine(['RUC', 'RUC/FWD', 'MID']),
    });
    expect(vorpMap.get('ruc-a')?.vorpScore).toBe(0);
    expect(vorpMap.get('ruc-b')?.vorpScore).toBe(-0.6);
  });

  it('formats Footywire injury diagnosis + return ETA without redundant Test labels', () => {
    expect(
      formatInjurySummary({
        injuryStatus: 'injured',
        injuryDetail: 'Hamstring',
        injuryReturn: '2-3 weeks',
      })
    ).toBe('Injured: Hamstring (2-3 weeks)');

    expect(
      formatInjurySummary({
        injuryStatus: 'questionable',
        injuryDetail: 'Calf tightness',
        injuryReturn: 'Test',
      })
    ).toBe('Test: Calf tightness');

    expect(
      formatInjurySummary({
        injuryStatus: 'out',
        injuryDetail: 'ACL',
        injuryReturn: 'Season',
      })
    ).toBe('Out: ACL (Season)');

    expect(formatInjurySummary({ injuryStatus: 'injured' })).toBe('Injured');
    expect(formatInjurySummary({ injuryStatus: 'healthy' })).toBeNull();
  });

  it('formats mid-season bye badges, filters bye rounds (including Avoid R13), and flags 3+ bye stacks', () => {
    expect(formatByeRoundsBadge([3, 13])).toBe('Bye R13');
    expect(formatByeRoundsBadge([14])).toBe('Bye R14');
    expect(formatByeRoundsBadge([])).toBeNull();

    expect(matchesByeRoundFilter([3, 13], 'ONLY_R13')).toBe(true);
    expect(matchesByeRoundFilter([3, 13], 'AVOID_R13')).toBe(false);
    expect(matchesByeRoundFilter([14], 'AVOID_R13')).toBe(true);

    const warnings = computeByeStackWarningsForPlayers([
      makeScoredPlayer('p1', 'MID', 3, { name: 'Nick Daicos', byeRounds: [3, 13] }),
      makeScoredPlayer('p2', 'DEF', 2, { name: 'Dan Houston', byeRounds: [13] }),
      makeScoredPlayer('p3', 'FWD', 1.8, { name: 'Isaac Heeney', byeRounds: [13] }),
      makeScoredPlayer('p4', 'RUC', 2.2, { name: 'Max Gawn', byeRounds: [14] }),
    ]);

    expect(warnings).toEqual([
      {
        round: 13,
        count: 3,
        playerNames: ['Nick Daicos', 'Dan Houston', 'Isaac Heeney'],
      },
    ]);
  });
});
