import type { Pool } from './dawsonExample';

export const POOLS: readonly Pool[] = ['off', 'mid', 'def'];
export const POOL_NAME: Record<Pool, string> = { off: 'Attack', mid: 'Midfield', def: 'Defence' };
/** Each part's fill: attack cobalt, midfield sun, defence ink (semantic roles, never hex). */
export const POOL_FILL: Record<Pool, string> = {
  off: 'bg-primary',
  mid: 'bg-warning',
  def: 'bg-foreground',
};

/** A true minus sign, and no "−0.0". */
const minus = (s: string) => (/^-0(\.0+)?$/u.test(s) ? s.slice(1) : s.replace('-', '−'));
const fmt = (n: number, dp: number) =>
  minus(n.toLocaleString('en-AU', { minimumFractionDigits: dp, maximumFractionDigits: dp }));
export const f0 = (n: number) => fmt(n, 0);
export const f1 = (n: number) => fmt(n, 1);
export const f2 = (n: number) => fmt(n, 2);
export const f3 = (n: number) => fmt(n, 3);
export const f4 = (n: number) => fmt(n, 4);
/** Rounds to `dp` decimals as a number, matching what the formatters print. */
export const round = (n: number, dp: number) => Math.round(n * 10 ** dp) / 10 ** dp;
export const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);
export const lastOf = <T>(items: readonly T[]): T => {
  const item = items.at(-1);
  if (item === undefined) throw new Error('expected at least one item');
  return item;
};
export { ordinal } from '@/lib/formatters';

/** Rounds each value to 1 decimal so that what is printed adds up to the total printed (largest remainder). */
export function tenthsAddingTo(total: number, values: readonly number[]): number[] {
  const tenths = values.map((v) => Math.floor(v * 10));
  const spare = Math.round(total * 10) - sum(tenths);
  const bumped = values
    .map((v, i) => ({ i, rest: v * 10 - Math.floor(v * 10) }))
    .sort((a, b) => b.rest - a.rest)
    .slice(0, spare)
    .map(({ i }) => i);
  return tenths.map((t, i) => (t + (bumped.includes(i) ? 1 : 0)) / 10);
}
