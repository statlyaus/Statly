import { describe, expect, it } from 'vitest';

import {
  applyPracticePick,
  buildPracticeDraftSummary,
  canTeamDraftPlayer,
  chooseBotPick,
  chooseUserAutoPick,
  createPracticeDraftState,
  getOnClockTeam,
  getTeamIndexForPick,
  PRACTICE_DRAFT_PRESETS,
  type PracticeDraftConfig,
  type PracticeDraftPlayer,
} from './practiceDraftEngine';

function buildTestPool(countPerPosition = 20): PracticeDraftPlayer[] {
  const positions = ['DEF', 'MID', 'RUC', 'FWD', 'MID/FWD', 'DEF/MID'];
  const players: PracticeDraftPlayer[] = [];
  let rank = 1;
  for (let i = 0; i < countPerPosition; i += 1) {
    for (const position of positions) {
      players.push({
        id: `p-${rank}`,
        name: `Player ${rank}`,
        club: 'Carlton',
        position,
        games: 20,
        overall: Number((10 - rank * 0.12).toFixed(2)),
        rank,
      });
      rank += 1;
    }
  }
  return players;
}

function makeConfig(overrides: Partial<PracticeDraftConfig> = {}): PracticeDraftConfig {
  return {
    teamCount: 6,
    userSlot: 2,
    format: 'SNAKE',
    presetId: 'QUICK_10',
    positionLimits: { ...PRACTICE_DRAFT_PRESETS.QUICK_10.positionLimits },
    pickSeconds: 60,
    botSpeed: 'FAST',
    seed: 42,
    ...overrides,
  };
}

describe('practiceDraftEngine', () => {
  it('computes snake and linear draft orders accurately', () => {
    expect(getTeamIndexForPick(1, 4, 'SNAKE')).toBe(0);
    expect(getTeamIndexForPick(4, 4, 'SNAKE')).toBe(3);
    expect(getTeamIndexForPick(5, 4, 'SNAKE')).toBe(3);
    expect(getTeamIndexForPick(8, 4, 'SNAKE')).toBe(0);
    expect(getTeamIndexForPick(9, 4, 'SNAKE')).toBe(0);

    expect(getTeamIndexForPick(5, 4, 'LINEAR')).toBe(0);
    expect(getTeamIndexForPick(8, 4, 'LINEAR')).toBe(3);
  });

  it('completes a full practice draft vs bots with every pick legal under roster limits', () => {
    const pool = buildTestPool(30);
    const config = makeConfig({ teamCount: 6, userSlot: 3, format: 'SNAKE' });
    let state = createPracticeDraftState(config, pool.length);

    expect(state.totalPicks).toBe(60);

    while (!state.completed) {
      const team = getOnClockTeam(state);
      expect(team).not.toBeNull();
      const player = team!.isUser
        ? chooseUserAutoPick(state, pool, [])
        : chooseBotPick(state, pool, team!);
      expect(player).not.toBeNull();
      const check = canTeamDraftPlayer(team!, state.config.positionLimits, player!.position);
      expect(check.allowed).toBe(true);
      state = applyPracticePick(state, player!, !team!.isUser);
    }

    expect(state.completed).toBe(true);
    expect(state.picks).toHaveLength(60);
    expect(new Set(state.draftedPlayerIds).size).toBe(60);
    for (const team of state.teams) {
      expect(team.picks).toHaveLength(10);
    }

    const summary = buildPracticeDraftSummary(state);
    expect(summary).toHaveLength(6);
    expect(summary.map((item) => item.rank)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(summary.some((item) => item.isUser)).toBe(true);
  });

  it('honors the user queue when auto-picking and skips players that do not fit open spots', () => {
    const pool = buildTestPool(10);
    const config = makeConfig({
      teamCount: 4,
      userSlot: 1,
      format: 'LINEAR',
      positionLimits: { DEF: 1, MID: 1, RUC: 1, FWD: 1, BENCH: 0 },
    });
    let state = createPracticeDraftState(config, pool.length);

    const ruc1 = pool.find((player) => player.position === 'RUC')!;
    const ruc2 = pool.find((player) => player.position === 'RUC' && player.id !== ruc1.id)!;

    // User drafts first RUC (fills the only RUC spot, with 0 bench).
    state = applyPracticePick(state, ruc1, false);
    // Advance 3 bot picks so user is back on the clock.
    for (let i = 0; i < 3; i += 1) {
      const bot = getOnClockTeam(state)!;
      state = applyPracticePick(state, chooseBotPick(state, pool, bot)!, true);
    }

    const userTeam = getOnClockTeam(state)!;
    expect(userTeam.isUser).toBe(true);
    expect(canTeamDraftPlayer(userTeam, config.positionLimits, ruc2.position).allowed).toBe(false);

    // Pick an available MID further down the board so queue preference is genuinely tested.
    const availableMid = pool.find(
      (player) =>
        player.position === 'MID' &&
        !state.draftedPlayerIds.includes(player.id) &&
        player.rank > 10
    )!;
    expect(availableMid).toBeDefined();

    // Queue puts illegal ruc2 ahead of legal availableMid; auto-pick must skip ruc2 and pick availableMid.
    const chosen = chooseUserAutoPick(state, pool, [ruc2.id, availableMid.id]);
    expect(chosen?.id).toBe(availableMid.id);
  });
});
