import { describe, expect, it } from 'vitest';

import { createAflTradeContentAddress } from '@/server/aflTradeIntelligence/artifacts/contentAddress';
import {
  fitStatlyValueLayer1,
  statlyValueMarginPrediction,
  statlyValueMatchValue,
  STATLY_VALUE_LAYER1_RULES,
} from '@/server/aflTradeIntelligence/modeling/statlyValueLayer1';
import {
  statlyValueMatchDesign,
  statlyValueMatchesInPlayOrder,
  type StatlyValueMatch,
  type StatlyValuePlayerMatch,
  type StatlyValuePlayerMatchReadModel,
} from '@/server/aflTradeIntelligence/modeling/statlyValueMatchDesign';

/** Seeded mulberry32, so the league is the same on every run. */
function rng(seed: number) {
  let state = seed >>> 0;
  const uniform = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const normal = () => Math.sqrt(-2 * Math.log(1 - uniform())) * Math.cos(2 * Math.PI * uniform());
  const poisson = (mean: number) => {
    const limit = Math.exp(-mean);
    let k = 0;
    for (let p = uniform(); p > limit; p *= uniform()) k++;
    return k;
  };
  return { uniform, normal, poisson };
}

const STAT_KEYS = ['clearances', 'marks', 'clangers'];
/** True points of margin per expected count: clearances help most, clangers hurt. */
const TRUE_WEIGHTS = [2, 0.5, -1];
const CLUBS = ['ADE', 'BRI', 'CAR', 'COL', 'ESS', 'FRE'];

/** A small league with a known truth: 6 clubs of 30, 22 fielded a match, 2015 to 2019. */
function league(seed = 7): StatlyValuePlayerMatchReadModel {
  const random = rng(seed);
  const players = CLUBS.flatMap((club) =>
    Array.from({ length: 30 }, (_, i) => ({
      id: `${club}-${String(i).padStart(2, '0')}`,
      club,
      role: i % 2,
      rates: [
        3 * Math.exp(0.4 * random.normal()),
        4 * Math.exp(0.3 * random.normal()),
        2.5 * Math.exp(0.3 * random.normal()),
      ],
    }))
  );
  const matches: StatlyValueMatch[] = [];
  const rows: StatlyValuePlayerMatch[] = [];
  for (let season = 2015; season <= 2019; season++)
    for (let round = 1; round <= 10; round++)
      for (let game = 0; game < 3; game++) {
        const order = [...CLUBS].sort(() => random.uniform() - 0.5);
        const [home, away] = [order[0]!, order[1]!];
        const matchId = `${season}-${String(round).padStart(2, '0')}-${game}`;
        let strength = 0;
        for (const club of [home, away]) {
          const squad = players.filter((p) => p.club === club).sort(() => random.uniform() - 0.5);
          for (const p of squad.slice(0, 22)) {
            const tog = 0.75 + 0.2 * random.uniform();
            const contribution = p.rates.reduce(
              (s, rate, k) => s + TRUE_WEIGHTS[k]! * rate * tog,
              0
            );
            strength += club === home ? contribution : -contribution;
            rows.push({
              matchId,
              playerId: p.id,
              clubId: club,
              role: p.role,
              timeOnGround: tog,
              stats: p.rates.map((rate) => random.poisson(rate * tog)),
            });
          }
        }
        matches.push({
          matchId,
          season,
          round,
          final: false,
          homeClubId: home,
          awayClubId: away,
          margin: Math.round(6 + strength + 12 * random.normal()),
        });
      }
  matches.sort(
    (a, b) => a.season - b.season || a.round - b.round || (a.matchId < b.matchId ? -1 : 1)
  );
  return {
    readModelId: createAflTradeContentAddress('test-player-match-read-model', { seed }),
    statKeys: STAT_KEYS,
    roles: ['inside', 'outside'],
    matches,
    rows,
  };
}

const TRAIN = [2016, 2019] as const;

describe('Statly Value Layer 1 fit', () => {
  const model = league();
  const fit = fitStatlyValueLayer1(model, { trainSeasons: TRAIN });

  it('recovers which stats win matches, and home advantage', () => {
    const { weights, homeAdvantage } = fit.content;
    expect(weights.clearances).toBeGreaterThan(weights.marks!);
    expect(weights.clearances).toBeGreaterThan(0);
    expect(weights.clangers).toBeLessThan(0);
    expect(homeAdvantage).toBeGreaterThan(0);
    expect(STATLY_VALUE_LAYER1_RULES.lambdaGrid).toContain(fit.content.lambda);
    expect(fit.content.fitWindow).toEqual({ from: 2016, through: 2019, matches: 120 });
    expect(fit.content.pointsPerWin).toBeGreaterThan(0);
  });

  it('is byte for byte deterministic and carries its input identity', () => {
    expect(fitStatlyValueLayer1(league(), { trainSeasons: TRAIN }).fitId).toBe(fit.fitId);
    expect(fit.fitId).toMatch(/^statly-value-layer1-fit:[a-f0-9]{64}$/);
    const relabelled = {
      ...model,
      readModelId: createAflTradeContentAddress('test-player-match-read-model', { seed: 'other' }),
    };
    expect(fitStatlyValueLayer1(relabelled, { trainSeasons: TRAIN }).fitId).not.toBe(fit.fitId);
  });

  it('sets replacement so the fringe players are worth zero on average', () => {
    const played = statlyValueMatchesInPlayOrder(model);
    let value = 0;
    let tog = 0;
    for (const season of [2016, 2017, 2018, 2019])
      for (const club of CLUBS) {
        const games = new Map<string, number>();
        const clubRows = played
          .filter(({ match }) => match.season === season)
          .flatMap(({ rows }) => rows.filter((row) => row.clubId === club));
        for (const row of clubRows) games.set(row.playerId, (games.get(row.playerId) ?? 0) + 1);
        const ranked = [...games]
          .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
          .map(([id]) => id);
        const fringe = new Set(ranked.slice(22));
        for (const row of clubRows.filter((r) => fringe.has(r.playerId))) {
          value += statlyValueMatchValue(fit.content, row);
          tog += row.timeOnGround;
        }
      }
    expect(tog).toBeGreaterThan(0);
    expect(Math.abs(value / tog)).toBeLessThan(1e-6);
  });

  it('predicts the margin from the design it was fitted on', () => {
    const design = statlyValueMatchDesign(statlyValueMatchesInPlayOrder(model), {
      stats: 3,
      roles: 2,
    });
    const errors = design.x.map(
      (row, i) => design.y[i]! - statlyValueMarginPrediction(fit.content, row)
    );
    const homeOnly = design.y.map((margin) => margin - fit.content.homeAdvantage);
    const rmse = (values: number[]) =>
      Math.sqrt(values.reduce((s, v) => s + v * v, 0) / values.length);
    expect(rmse(errors)).toBeLessThan(rmse(homeOnly));
  });
});

describe('Statly Value match design', () => {
  const model = league();
  const shape = { stats: 3, roles: 2 };

  it('treats the first season as burn-in and never reads the match it describes', () => {
    const base = statlyValueMatchDesign(statlyValueMatchesInPlayOrder(model), shape);
    expect(base.seasons.every((season) => season > 2015)).toBe(true);
    const target = model.matches.findIndex((m) => m.season === 2017);
    const id = model.matches[target]!.matchId;
    const changed = {
      ...model,
      rows: model.rows.map((row) => (row.matchId === id ? { ...row, stats: [40, 40, 0] } : row)),
    };
    const after = statlyValueMatchDesign(statlyValueMatchesInPlayOrder(changed), shape);
    const at = base.matchIds.indexOf(id);
    expect(after.x[at]).toEqual(base.x[at]);
    expect(after.x.slice(at + 1)).not.toEqual(base.x.slice(at + 1));
  });

  it('reads only earlier seasons when frozen at the season start', () => {
    const id = model.matches.find((m) => m.season === 2017 && m.round === 2)!.matchId;
    const changed = {
      ...model,
      rows: model.rows.map((row) => (row.matchId === id ? { ...row, stats: [40, 40, 0] } : row)),
    };
    const before = statlyValueMatchDesign(statlyValueMatchesInPlayOrder(model), shape, {
      freezeAtSeasonStart: true,
    });
    const after = statlyValueMatchDesign(statlyValueMatchesInPlayOrder(changed), shape, {
      freezeAtSeasonStart: true,
    });
    const in2017 = before.seasons.flatMap((season, i) => (season === 2017 ? [i] : []));
    expect(in2017.map((i) => after.x[i])).toEqual(in2017.map((i) => before.x[i]));
    const in2018 = before.seasons.flatMap((season, i) => (season === 2018 ? [i] : []));
    expect(in2018.map((i) => after.x[i])).not.toEqual(in2018.map((i) => before.x[i]));
  });

  it.each([
    [
      'matches out of play order',
      (m: StatlyValuePlayerMatchReadModel) => ({
        ...m,
        matches: [m.matches[1]!, m.matches[0]!, ...m.matches.slice(2)],
      }),
      /out of play order/,
    ],
    [
      'a row for neither side',
      (m: StatlyValuePlayerMatchReadModel) => ({
        ...m,
        rows: [{ ...m.rows[0]!, clubId: 'XXX' }, ...m.rows.slice(1)],
      }),
      /neither side/,
    ],
    [
      'a repeated row',
      (m: StatlyValuePlayerMatchReadModel) => ({ ...m, rows: [m.rows[0]!, ...m.rows] }),
      /repeated/,
    ],
    [
      'a fractional count',
      (m: StatlyValuePlayerMatchReadModel) => ({
        ...m,
        rows: [{ ...m.rows[0]!, stats: [1.5, 0, 0] }, ...m.rows.slice(1)],
      }),
      /whole, non-negative/,
    ],
    [
      'an unaddressed read model',
      (m: StatlyValuePlayerMatchReadModel) => ({ ...m, readModelId: 'local' }),
      /content-addressed id/,
    ],
    [
      'a season that is not a whole number',
      (m: StatlyValuePlayerMatchReadModel) => ({
        ...m,
        matches: [{ ...m.matches[0]!, season: Number.NaN }, ...m.matches.slice(1)],
      }),
      /whole season/,
    ],
    [
      'a role first seen after the burn-in season',
      (m: StatlyValuePlayerMatchReadModel) => {
        const later = new Set(m.matches.filter((x) => x.season === 2017).map((x) => x.matchId));
        const index = m.rows.findIndex((row) => later.has(row.matchId));
        const rows = [...m.rows];
        rows[index] = { ...rows[index]!, role: m.roles.length };
        return { ...m, roles: [...m.roles, 'ruck'], rows };
      },
      /role with no earlier-season matches/,
    ],
  ])('refuses %s', (_label, mutate, message) => {
    expect(() => fitStatlyValueLayer1(mutate(model), { trainSeasons: TRAIN })).toThrow(message);
  });

  it('refuses a training window that starts in the burn-in season', () => {
    expect(() => fitStatlyValueLayer1(model, { trainSeasons: [2015, 2019] })).toThrow(
      /Training season 2015/
    );
  });
});
