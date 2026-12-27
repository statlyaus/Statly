import type { LineupAnswer, SquadPlayer } from './teamTypes';

/** Test data: a squad of four for a side of two defenders and a ruck. */
const player = (playerId: string, name: string, position: string): SquadPlayer => ({
  playerId,
  name,
  position,
  club: 'Geelong',
  gameStartsAt: null,
  opponent: null,
  isHome: null,
  bye: false,
  injury: null,
});

export const lineupAnswer = (over: Partial<LineupAnswer> = {}): LineupAnswer => ({
  requestedRound: 5,
  savedRound: 5,
  carriedFromRound: null,
  defaultSource: null,
  players: [
    { playerId: 'ann', slot: 'DEF', slotIndex: 0, lockedAt: null },
    { playerId: 'bea', slot: 'DEF', slotIndex: 1, lockedAt: null },
    { playerId: 'rae', slot: 'RUC', slotIndex: 0, lockedAt: null },
  ],
  autosubs: [],
  rosterPlayers: [
    player('ann', 'Ann Able', 'DEF'),
    player('bea', 'Bea Best', 'DEF'),
    player('rae', 'Rae Tall', 'RUC'),
    player('dee', 'Dee Spare', 'DEF'),
  ],
  departedPlayers: [],
  opponentTeam: null,
  rounds: [
    { round: 5, status: 'SCHEDULED', startsAt: '2030-01-10T08:00:00Z', lockState: 'OPEN' },
    { round: 6, status: 'SCHEDULED', startsAt: '2030-01-17T08:00:00Z', lockState: 'OPEN' },
  ],
  playerStats: null,
  lineupSlots: { FWD: 0, DEF: 2, MID: 0, RUC: 1, UTIL: 0 },
  interchangeSlots: 0,
  lockPolicy: 'INDIVIDUAL_GAME_START',
  setupRequired: false,
  context: { startsAt: '2030-01-10T08:00:00Z', lockAt: null, lockState: 'OPEN' },
  ...over,
});
