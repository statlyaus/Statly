/**
 * Freezes plain objects and arrays all the way down. Class instances, functions and typed arrays are
 * left alone: freezing a typed array throws.
 */
export function deepFreeze<T>(value: T): T {
  // An already frozen object can still hold unfrozen children, so visited objects are tracked apart.
  const visited = new WeakSet<object>();
  const pending: unknown[] = [value];
  while (pending.length > 0) {
    const next = pending.pop();
    if (typeof next !== 'object' || next === null || visited.has(next)) continue;
    visited.add(next);
    const prototype: unknown = Object.getPrototypeOf(next);
    if (!Array.isArray(next) && prototype !== Object.prototype && prototype !== null) continue;
    Object.freeze(next);
    for (const child of Object.values(next)) pending.push(child);
  }
  return value;
}

/**
 * Builds an expensive fixture once per test file. The result is deep-frozen, so a test that mutates
 * it throws at the mutation instead of changing what the next test sees.
 */
export function sharedFixture<T>(build: () => Promise<T>): () => Promise<T> {
  let built: Promise<T> | undefined;
  return () => (built ??= build().then(deepFreeze));
}
