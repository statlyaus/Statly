/**
 * Thrown by a page (or the sitemap) that reads the trades when they are switched on but the approved
 * bundle could not be loaded, so that a passing failure is not kept as a "trades unavailable" page.
 * Throwing keeps it out of the pages built once and kept until the next deploy (each trade and club).
 * For the pages rendered per request it is not enough: their caching rule is on the error too, so
 * `src/proxy.ts` marks the answer uncacheable.
 */
export function tradeBundleLoadFailed(): never {
  throw new Error('The approved trade bundle could not be loaded');
}
