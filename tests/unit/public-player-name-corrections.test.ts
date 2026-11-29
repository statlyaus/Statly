import { describe, expect, it } from 'vitest';

import { correctPlayerNames } from '@/server/aflTradeIntelligence/publication/playerNameCorrections';

/**
 * Seven player names reach the trade bundle without their apostrophe ("Nathan ODriscoll"). The public
 * pages correct them by player id, and only while the bundle still has the unpunctuated spelling.
 */

const ODRISCOLL = 'player:d78438efa08068652ab3e05ec6d8974f0749e51f7c2f217b52de7e47d10f73bd';
const DAMBROSIO = 'player:be82dfe554ce2668a9f94b867ec9561cd9ef49e91b6b165e598e4c1cbd4cb30c';

describe('correctPlayerNames', () => {
  it('restores the apostrophe for a listed player', () => {
    expect(
      correctPlayerNames([
        [ODRISCOLL, 'Nathan ODriscoll'],
        [DAMBROSIO, 'Massimo DAmbrosio'],
      ])
    ).toEqual([
      [ODRISCOLL, "Nathan O'Driscoll"],
      [DAMBROSIO, "Massimo D'Ambrosio"],
    ]);
  });

  it('leaves every other player, and a listed player whose bundle name has changed, as they are', () => {
    const players = [
      ['player:other', 'Olli Hotton'],
      ['player:other-2', 'Aiden ODriscoll'],
      [ODRISCOLL, "Nathan O'Driscoll"],
    ] as const;
    expect(correctPlayerNames(players)).toEqual(players);
  });
});
