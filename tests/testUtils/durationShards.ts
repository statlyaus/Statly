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

/** Items only the last shard can run, and the extra setup that costs it. */
export interface LastShardOnly<T> {
  matches: (item: T) => boolean;
  setupSeconds: number;
}

export function shardByDuration<T>(
  items: readonly T[],
  keyOf: (item: T) => string,
  durations: FileDurations,
  count: number,
  lastShardOnly?: LastShardOnly<T>
): T[][] {
  const shards = Array.from({ length: count }, () => ({ total: 0, items: [] as T[] }));
  const last = shards[count - 1]!;
  const ordered = longestFirst(items, keyOf, durations);
  if (lastShardOnly) {
    last.total = lastShardOnly.setupSeconds;
    for (const { item, seconds } of ordered.filter(({ item }) => lastShardOnly.matches(item))) {
      last.total += seconds;
      last.items.push(item);
    }
  }
  for (const { item, seconds } of ordered) {
    if (lastShardOnly?.matches(item)) continue;
    const target = shards.reduce((least, shard) => (shard.total < least.total ? shard : least));
    target.total += seconds;
    target.items.push(item);
  }
  return shards.map((shard) => shard.items);
}
