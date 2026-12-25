import { describe, expect, it } from 'vitest';

import { gamesByClub, playerGameFields } from '@/server/leagues/playerGames';

const game = {
  matchUid: '2025-R3-GEE-HAW',
  homeClub: 'Geelong',
  awayClub: 'Hawthorn',
  homePoints: 92,
  awayPoints: 71,
  state: 'FINAL' as const,
  startsAt: null,
};

describe('lineup players’ AFL games', () => {
  const games = gamesByClub([game], [{ confirmed_bye_teams: ['Brisbane Lions'] }]);

  it('reads one game from each club’s side', () => {
    expect(playerGameFields('Geelong', games).game).toMatchObject({
      opponent: 'Hawthorn',
      points: 92,
      opponentPoints: 71,
    });
    expect(playerGameFields('Hawthorn', games).game).toMatchObject({
      opponent: 'Geelong',
      points: 71,
      opponentPoints: 92,
    });
  });

  it('knows a bye, and says nothing about a club missing from the fixture', () => {
    expect(playerGameFields('Brisbane Lions', games).game).toEqual({ state: 'BYE' });
    expect(playerGameFields('Carlton', games)).toEqual({ club: 'Carlton' });
    expect(playerGameFields(null, games)).toEqual({});
  });
});
