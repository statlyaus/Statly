import { describe, expect, it } from 'vitest';

import {
  applyPracticePick,
  buildPracticeDraftReportCard,
  buildPracticeDraftSummary,
  canTeamDraftPlayer,
  chooseBotPick,
  chooseUserAutoPick,
  computePositionalCliffAlerts,
  computeRecommendedPicks,
  computeTeamCategoryProfile,
  createPracticeDraftState,
  getEffectiveOverall,
  getOnClockTeam,
  getPicksUntilUserTurn,
  getTeamIndexForPick,
  PRACTICE_DRAFT_PRESETS,
  undoToLastUserTurn,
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

  it('drafts a full 18-team league from its last slot', () => {
    const state = createPracticeDraftState(makeConfig({ teamCount: 18, userSlot: 18 }), 500);
    expect(state.teams).toHaveLength(18);
    expect(state.teams[17]?.isUser).toBe(true);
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
        player.position === 'MID' && !state.draftedPlayerIds.includes(player.id) && player.rank > 10
    )!;
    expect(availableMid).toBeDefined();

    // Queue puts illegal ruc2 ahead of legal availableMid; auto-pick must skip ruc2 and pick availableMid.
    const chosen = chooseUserAutoPick(state, pool, [ruc2.id, availableMid.id]);
    expect(chosen?.id).toBe(availableMid.id);
  });

  it('computes picks until turn, recommendations, category profile, and report card', () => {
    const pool = buildTestPool(20).map((player, idx) => ({
      ...player,
      categoryZ: {
        goals: idx % 2 === 0 ? 1.5 : -0.4,
        tackles: idx % 3 === 0 ? 1.8 : 0.1,
        inside50s: 0.5,
        intercepts: 0.4,
        contestedMarks: 0.2,
        rebound50s: 0.3,
        contestedPossessions: 0.9,
        effectiveDisposals: 0.8,
        scoreInvolvements: 0.7,
      },
    }));
    const config = makeConfig({ teamCount: 4, userSlot: 3, format: 'SNAKE' });
    let state = createPracticeDraftState(config, pool.length);

    expect(getPicksUntilUserTurn(state)).toBe(2);

    const userTeamBefore = state.teams.find((t) => t.isUser)!;
    const recs = computeRecommendedPicks(state, pool, userTeamBefore, 3);
    expect(recs).toHaveLength(3);
    expect(recs[0].reason.length).toBeGreaterThan(0);

    while (!state.completed) {
      const team = getOnClockTeam(state)!;
      const pick = team.isUser
        ? chooseUserAutoPick(state, pool, [])!
        : chooseBotPick(state, pool, team)!;
      state = applyPracticePick(state, pick, !team.isUser);
    }

    const userTeamAfter = state.teams.find((t) => t.isUser)!;
    const profile = computeTeamCategoryProfile(userTeamAfter);
    expect(profile.effectiveDisposals).toBeGreaterThan(0);

    const report = buildPracticeDraftReportCard(state);
    expect(report).not.toBeNull();
    expect(report!.categoryRanks).toHaveLength(9);
    expect(report!.strongest).toHaveLength(2);
    expect(report!.weakest).toHaveLength(2);
    expect(['A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'D']).toContain(report!.grade);
  });

  it('recalculates Z-scores when punting categories, detects cliffs, and rewinds on undo', () => {
    const pool = buildTestPool(15).map((player, idx) => ({
      ...player,
      overall: idx === 0 ? 12 : idx === 1 ? 10 : 4 - idx * 0.1,
      categoryZ: {
        goals: idx === 0 ? 4.0 : 0.0,
        tackles: idx === 0 ? 1.0 : 3.0,
        inside50s: 1.0,
        intercepts: 1.0,
        contestedMarks: 1.0,
        rebound50s: 1.0,
        contestedPossessions: 1.0,
        effectiveDisposals: 1.0,
        scoreInvolvements: 1.0,
      },
    }));

    expect(getEffectiveOverall(pool[0], [])).toBe(12);
    // Punting goals drops player 0's 4.0 goal contribution.
    expect(getEffectiveOverall(pool[0], ['goals'])).toBe(8);

    const config = makeConfig({ teamCount: 4, userSlot: 2, format: 'SNAKE' });
    let state = createPracticeDraftState(config, pool.length);

    const cliffs = computePositionalCliffAlerts(state, pool);
    expect(cliffs.length).toBeGreaterThan(0);

    // Advance pick 1 (bot) + pick 2 (user) + pick 3 (bot)
    state = applyPracticePick(state, chooseBotPick(state, pool, getOnClockTeam(state)!)!, true);
    const userPickNumber = state.currentPickNumber;
    expect(getOnClockTeam(state)?.isUser).toBe(true);
    state = applyPracticePick(state, chooseUserAutoPick(state, pool, [])!, false);
    state = applyPracticePick(state, chooseBotPick(state, pool, getOnClockTeam(state)!)!, true);
    expect(state.picks).toHaveLength(3);

    const rewound = undoToLastUserTurn(state);
    expect(rewound.currentPickNumber).toBe(userPickNumber);
    expect(rewound.picks).toHaveLength(1);
    expect(getOnClockTeam(rewound)?.isUser).toBe(true);
  });
});
