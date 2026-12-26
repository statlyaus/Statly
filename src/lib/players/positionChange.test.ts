import { describe, expect, it } from 'vitest';

import {
  describeClubChange,
  describePositionChange,
  matchesPlayerMovementFilter,
  matchesPlayerPositionFilter,
} from './positionChange';

describe('describePositionChange', () => {
  it('identifies dual-position players and reports no change when previousPosition is absent', () => {
    expect(describePositionChange('DEF/MID', null)).toEqual({
      eligiblePositions: ['DEF', 'MID'],
      previousEligiblePositions: [],
      isDualPosition: true,
      hasChanged: false,
      gainedPositions: [],
      lostPositions: [],
      gainedDpp: false,
      badgeLabel: null,
      transitionLabel: null,
      detailLabel: null,
    });
  });

  it('detects gained dual-position eligibility such as MID to DEF/MID', () => {
    expect(describePositionChange('DEF/MID', 'MID')).toEqual({
      eligiblePositions: ['DEF', 'MID'],
      previousEligiblePositions: ['MID'],
      isDualPosition: true,
      hasChanged: true,
      gainedPositions: ['DEF'],
      lostPositions: [],
      gainedDpp: true,
      badgeLabel: 'Was MID',
      transitionLabel: 'MID → DEF/MID',
      detailLabel: 'Gained DEF eligibility',
    });
  });

  it('detects a full line switch such as FWD to DEF and lost dual eligibility', () => {
    const lineSwitch = describePositionChange('DEF', 'FWD');
    expect(lineSwitch.hasChanged).toBe(true);
    expect(lineSwitch.gainedPositions).toEqual(['DEF']);
    expect(lineSwitch.lostPositions).toEqual(['FWD']);
    expect(lineSwitch.gainedDpp).toBe(false);
    expect(lineSwitch.transitionLabel).toBe('FWD → DEF');
    expect(lineSwitch.detailLabel).toBe('Gained DEF · Lost FWD');

    const lostDpp = describePositionChange('MID', 'DEF/MID');
    expect(lostDpp.hasChanged).toBe(true);
    expect(lostDpp.gainedPositions).toEqual([]);
    expect(lostDpp.lostPositions).toEqual(['DEF']);
    expect(lostDpp.detailLabel).toBe('Lost DEF eligibility');
  });

  it('ignores primary/secondary ordering swaps that keep the same fantasy lineup eligibility', () => {
    const reordered = describePositionChange('MID/DEF', 'DEF/MID');
    expect(reordered.hasChanged).toBe(false);
    expect(reordered.gainedPositions).toEqual([]);
    expect(reordered.lostPositions).toEqual([]);
    expect(reordered.badgeLabel).toBeNull();
  });
});

describe('matchesPlayerPositionFilter', () => {
  it('matches single positions, dual-position eligibility, DPP filter, and compound DEF/MID strings', () => {
    expect(matchesPlayerPositionFilter('DEF/MID', 'ALL')).toBe(true);
    expect(matchesPlayerPositionFilter('DEF/MID', 'DEF')).toBe(true);
    expect(matchesPlayerPositionFilter('DEF/MID', 'MID')).toBe(true);
    expect(matchesPlayerPositionFilter('DEF/MID', 'FWD')).toBe(false);
    expect(matchesPlayerPositionFilter('DEF/MID', 'DPP')).toBe(true);
    expect(matchesPlayerPositionFilter('MID', 'DPP')).toBe(false);
    // Regression: selecting a dual-position string must match dual-position players in either order.
    expect(matchesPlayerPositionFilter('DEF/MID', 'DEF/MID')).toBe(true);
    expect(matchesPlayerPositionFilter('MID/DEF', 'DEF/MID')).toBe(true);
    expect(matchesPlayerPositionFilter('DEF', 'DEF/MID')).toBe(false);
  });
});

describe('describeClubChange and matchesPlayerMovementFilter', () => {
  it('normalizes AFL club aliases so Brisbane Lions vs Brisbane is not a false transfer', () => {
    expect(describeClubChange('Brisbane', 'Brisbane Lions')).toBeNull();
    expect(describeClubChange('Collingwood', 'Port Adelaide')).toEqual({
      previousClub: 'Port Adelaide',
      currentClub: 'Collingwood',
      badgeLabel: 'Ex-PA',
      detailLabel: 'Moved from Port Adelaide to Collingwood',
    });
  });

  it('filters players by position change, gained DPP, new line eligibility, and club transfer', () => {
    const gainedDef = {
      position: 'DEF/MID',
      previousPosition: 'MID',
      club: 'Collingwood',
      previousClub: 'Collingwood',
    };
    const tradedOnly = {
      position: 'DEF',
      previousPosition: 'DEF',
      club: 'Collingwood',
      previousClub: 'Port Adelaide',
    };

    expect(matchesPlayerMovementFilter(gainedDef, 'ALL')).toBe(true);
    expect(matchesPlayerMovementFilter(gainedDef, 'POSITION_CHANGE')).toBe(true);
    expect(matchesPlayerMovementFilter(gainedDef, 'GAINED_DPP')).toBe(true);
    expect(matchesPlayerMovementFilter(gainedDef, 'GAINED_DEF')).toBe(true);
    expect(matchesPlayerMovementFilter(gainedDef, 'GAINED_FWD')).toBe(false);
    expect(matchesPlayerMovementFilter(gainedDef, 'CLUB_CHANGE')).toBe(false);

    expect(matchesPlayerMovementFilter(tradedOnly, 'POSITION_CHANGE')).toBe(false);
    expect(matchesPlayerMovementFilter(tradedOnly, 'CLUB_CHANGE')).toBe(true);
  });
});
