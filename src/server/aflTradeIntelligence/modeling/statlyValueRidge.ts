/**
 * Ridge regression for Statly Value Layer 1 (docs/architecture/afl-statly-value-method.md). One row
 * per match, home side minus away side, so there is no intercept: a neutral final with equal sides
 * predicts a margin of 0, and the first column (the home flag) carries home advantage unpenalized.
 * The other columns are scaled, not centred (a differential's natural zero is meaningful), before the
 * penalty. Pure and deterministic.
 */
import { round, solve } from './valueLineFit';

export interface StatlyValueRidgeModel {
  /** Coefficients in the design's raw units, one per column. */
  coefficients: number[];
}

export const predictStatlyValueRidge = (model: StatlyValueRidgeModel, row: readonly number[]) =>
  row.reduce((sum, value, column) => sum + value * model.coefficients[column]!, 0);

export function fitStatlyValueRidge(
  x: readonly (readonly number[])[],
  y: readonly number[],
  lambda: number
): StatlyValueRidgeModel {
  if (x.length === 0 || x.length !== y.length) throw new Error('Ridge needs one response per row.');
  if (!(lambda >= 0)) throw new Error('Ridge needs a non-negative penalty.');
  const width = x[0]!.length;
  const scale = new Array<number>(width).fill(1);
  for (let column = 1; column < width; column++)
    scale[column] = Math.sqrt(x.reduce((sum, row) => sum + row[column]! ** 2, 0) / x.length) || 1;
  const a = Array.from({ length: width }, () => new Array<number>(width).fill(0));
  const b = new Array<number>(width).fill(0);
  const z = new Array<number>(width).fill(0);
  x.forEach((row, index) => {
    for (let column = 0; column < width; column++) z[column] = row[column]! / scale[column]!;
    for (let i = 0; i < width; i++) {
      b[i]! += z[i]! * y[index]!;
      for (let j = 0; j < width; j++) a[i]![j]! += z[i]! * z[j]!;
    }
  });
  for (let column = 1; column < width; column++) a[column]![column]! += lambda;
  // Every match at a neutral ground would leave the home flag empty and the system singular.
  a[0]![0]! += 1e-9;
  const beta = solve(a, b);
  return { coefficients: beta.map((value, column) => value / scale[column]!) };
}

export interface StatlyValueRidgeCrossValidation {
  lambda: number;
  model: StatlyValueRidgeModel;
  /** Root mean squared error of each penalty on the held-out seasons, pooled over all folds. */
  byLambda: { lambda: number; rmse: number }[];
  /** The chosen penalty's out-of-fold prediction for every row. */
  outOfFold: number[];
}

/**
 * Chooses the penalty by leaving one training season out at a time (each fold rescales its own
 * columns), then refits on every training season. RMSEs are compared at six decimals and ties go to
 * the smaller penalty, so the choice never rests on floating-point noise.
 */
export function crossValidateStatlyValueRidge(
  x: readonly (readonly number[])[],
  y: readonly number[],
  seasons: readonly number[],
  grid: readonly number[]
): StatlyValueRidgeCrossValidation {
  const folds = [...new Set(seasons)].sort((left, right) => left - right);
  if (folds.length < 2) throw new Error('Cross-validation needs at least two training seasons.');
  const runs = grid.map((lambda) => {
    const outOfFold = new Array<number>(x.length).fill(0);
    for (const held of folds) {
      const train = x.flatMap((row, index) => (seasons[index] === held ? [] : [index]));
      const model = fitStatlyValueRidge(
        train.map((index) => x[index]!),
        train.map((index) => y[index]!),
        lambda
      );
      x.forEach((row, index) => {
        if (seasons[index] === held) outOfFold[index] = predictStatlyValueRidge(model, row);
      });
    }
    const squared = outOfFold.reduce((sum, mu, index) => sum + (y[index]! - mu) ** 2, 0);
    return { lambda, rmse: round(Math.sqrt(squared / x.length), 6), outOfFold };
  });
  const best = runs.reduce((left, right) =>
    right.rmse < left.rmse || (right.rmse === left.rmse && right.lambda < left.lambda)
      ? right
      : left
  );
  return {
    lambda: best.lambda,
    model: fitStatlyValueRidge(x, y, best.lambda),
    byLambda: runs.map(({ lambda, rmse }) => ({ lambda, rmse })),
    outOfFold: best.outOfFold,
  };
}
