/**
 * Statly Value, Layer 1 (docs/architecture/afl-statly-value-method.md): stat weights fitted so that
 * the players a club fields predict the margin, from what each had done before the match. Then a
 * player's match value, a replacement level and points per win. Pure and deterministic: the same read
 * model gives the same fit, byte for byte. Nothing reads it yet; HPN PAV stays the published unit.
 */
import { createAflTradeContentAddress } from '../artifacts/contentAddress';
import {
  STATLY_VALUE_EXPECTATION_RULES,
  statlyValueMatchDesign,
  statlyValueMatchesInPlayOrder,
  type StatlyValuePlayerMatch,
  type StatlyValuePlayerMatchReadModel,
} from './statlyValueMatchDesign';
import { crossValidateStatlyValueRidge, predictStatlyValueRidge } from './statlyValueRidge';
import { round } from './valueLineFit';

export const STATLY_VALUE_LAYER1_SCHEMA_VERSION = 'statly-value-layer1-fit/v1' as const;

export const STATLY_VALUE_LAYER1_RULES = {
  ...STATLY_VALUE_EXPECTATION_RULES,
  /** Penalties tried by leave-one-season-out cross-validation. */
  lambdaGrid: [1, 10, 30, 100, 300, 1000, 3000],
  /** Replacement level: players outside each club's this-many most-used (by games) in a season. */
  replacementOutsideMostUsed: 22,
} as const;
const RULES = STATLY_VALUE_LAYER1_RULES;

export interface StatlyValueLayer1Options {
  /** First and last season the weights and replacement level are fitted on. */
  trainSeasons: readonly [number, number];
  /** Expected lines from earlier seasons only (the like-for-like comparison with season PAV). */
  freezeAtSeasonStart?: boolean;
}

const rawMatchValue = (
  weights: readonly number[],
  roleOffsets: readonly number[],
  row: StatlyValuePlayerMatch
) =>
  row.stats.reduce(
    (sum, count, k) => sum + weights[k]! * count,
    roleOffsets[row.role]! * row.timeOnGround
  );

const normalDensity = (z: number) => Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);

/** Fits Layer 1 on the training seasons and publishes it as a content-addressed artifact. */
export function fitStatlyValueLayer1(
  model: StatlyValuePlayerMatchReadModel,
  options: StatlyValueLayer1Options
) {
  const [from, through] = options.trainSeasons;
  const played = statlyValueMatchesInPlayOrder(model);
  const K = model.statKeys.length;
  const design = statlyValueMatchDesign(
    played,
    { stats: K, roles: model.roles.length },
    { freezeAtSeasonStart: options.freezeAtSeasonStart }
  );
  const train = design.seasons.flatMap((season, index) =>
    season >= from && season <= through ? [index] : []
  );
  const trainSeasons = new Set(train.map((index) => design.seasons[index]!));
  for (let season = from; season <= through; season++)
    if (!trainSeasons.has(season))
      throw new Error(`Training season ${season} has no designed matches (missing or burn-in).`);
  const trainX = train.map((index) => design.x[index]!);
  const trainY = train.map((index) => design.y[index]!);
  const cv = crossValidateStatlyValueRidge(
    trainX,
    trainY,
    train.map((index) => design.seasons[index]!),
    RULES.lambdaGrid
  );
  // Rounded to the published decimals first, so replacement is computed from the weights a reader of
  // the artifact uses, and fringe players average zero against it to the published precision.
  const r = (value: number) => round(value, 6);
  const coefficients = cv.model.coefficients.map(r);
  const weights = coefficients.slice(1, 1 + K);
  const roleOffsets = coefficients.slice(1 + K);
  // Points of margin per win: the inverse of one extra point's mean effect on win probability, read
  // from out-of-fold predictions and their spread so the fit does not grade its own homework.
  const residualSd = Math.sqrt(
    cv.outOfFold.reduce((sum, mu, index) => sum + (trainY[index]! - mu) ** 2, 0) / trainY.length
  );
  const slope =
    cv.outOfFold.reduce((sum, mu) => sum + normalDensity(mu / residualSd) / residualSd, 0) /
    cv.outOfFold.length;

  // Replacement: value per full match of players outside each club-season's most-used, by games,
  // ties to the smaller player id. A common shift in every role offset cancels here, so value above
  // replacement does not depend on how the ridge splits the near-collinear role columns.
  const usage = new Map<string, Map<string, { games: number; value: number; tog: number }>>();
  for (const { match, rows } of played) {
    if (match.season < from || match.season > through) continue;
    for (const row of rows) {
      const key = `${match.season}|${row.clubId}`;
      const club = usage.get(key) ?? new Map();
      usage.set(key, club);
      const entry = club.get(row.playerId) ?? { games: 0, value: 0, tog: 0 };
      entry.games += 1;
      entry.tog += row.timeOnGround;
      entry.value += rawMatchValue(weights, roleOffsets, row);
      club.set(row.playerId, entry);
    }
  }
  let fringeValue = 0;
  let fringeTog = 0;
  for (const club of usage.values()) {
    const ranked = [...club].sort(
      ([leftId, left], [rightId, right]) =>
        right.games - left.games || (leftId < rightId ? -1 : leftId > rightId ? 1 : 0)
    );
    for (const [, entry] of ranked.slice(RULES.replacementOutsideMostUsed)) {
      fringeValue += entry.value;
      fringeTog += entry.tog;
    }
  }
  if (fringeTog === 0) throw new Error('No club used more than its most-used players.');

  const content = {
    schemaVersion: STATLY_VALUE_LAYER1_SCHEMA_VERSION,
    readModelId: model.readModelId,
    rules: RULES,
    statKeys: [...model.statKeys],
    roles: [...model.roles],
    fitWindow: { from, through, matches: trainY.length },
    freezeAtSeasonStart: options.freezeAtSeasonStart ?? false,
    lambda: cv.lambda,
    crossValidation: cv.byLambda,
    homeAdvantage: coefficients[0]!,
    weights: Object.fromEntries(model.statKeys.map((key, k) => [key, weights[k]!])),
    roleOffsets: Object.fromEntries(model.roles.map((role, i) => [role, roleOffsets[i]!])),
    replacementPerFullMatch: r(fringeValue / fringeTog),
    outOfFoldResidualSd: r(residualSd),
    pointsPerWin: r(1 / slope),
  };
  return { fitId: createAflTradeContentAddress('statly-value-layer1-fit', content), content };
}

export type StatlyValueLayer1Fit = ReturnType<typeof fitStatlyValueLayer1>;

/** A player's match value above replacement, in points of margin (divide by pointsPerWin for wins). */
export function statlyValueMatchValue(
  fit: StatlyValueLayer1Fit['content'],
  row: StatlyValuePlayerMatch
) {
  const weights = fit.statKeys.map((key) => fit.weights[key]!);
  const roleOffsets = fit.roles.map((role) => fit.roleOffsets[role]!);
  return rawMatchValue(weights, roleOffsets, row) - fit.replacementPerFullMatch * row.timeOnGround;
}

/** The fit's predicted margin for one row of `statlyValueMatchDesign`. */
export function statlyValueMarginPrediction(
  fit: StatlyValueLayer1Fit['content'],
  designRow: readonly number[]
) {
  const coefficients = [
    fit.homeAdvantage,
    ...fit.statKeys.map((key) => fit.weights[key]!),
    ...fit.roles.map((role) => fit.roleOffsets[role]!),
  ];
  return predictStatlyValueRidge({ coefficients }, designRow);
}
