/**
 * Splits test files across CI shards by measured duration: longest first, each to the shard with the
 * least total so far (ties go to the lower shard, equal durations are ordered by key). Every shard
 * job computes the same split from the same list, so each file runs in exactly one of them.
 */
export interface FileDurations {
  /** Seconds by file key, written by Scripts/dev/shard-durations.mjs. */
  measured: Readonly<Record<string, number>>;
  /** The estimate for a file that is not in the list. */
  unmeasuredSeconds: number;
}

export function medianSeconds(measured: Readonly<Record<string, number>>): number {
  const sorted = Object.values(measured).sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

export function longestFirst<T>(
  items: readonly T[],
  keyOf: (item: T) => string,
  durations: FileDurations
): { item: T; seconds: number }[] {
  return items
    .map((item) => {
      const key = keyOf(item);
      return { item, key, seconds: durations.measured[key] ?? durations.unmeasuredSeconds };
    })
    .sort((a, b) => b.seconds - a.seconds || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

export function shardByDuration<T>(
  items: readonly T[],
  keyOf: (item: T) => string,
  durations: FileDurations,
  count: number
): T[][] {
  const shards = Array.from({ length: count }, () => ({ total: 0, items: [] as T[] }));
  for (const { item, seconds } of longestFirst(items, keyOf, durations)) {
    const target = shards.reduce((least, shard) => (shard.total < least.total ? shard : least));
    target.total += seconds;
    target.items.push(item);
  }
  return shards.map((shard) => shard.items);
}
