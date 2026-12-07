/**
 * Thrown by a trade or club page when the trades are switched on but the approved bundle could not be
 * loaded. Those pages are built once per deploy and kept, so a passing failure must fail the request
 * (the error page, not kept) rather than be kept as a "trades unavailable" page until the next deploy.
 */
export function tradeBundleLoadFailed(): never {
  throw new Error('The approved trade bundle could not be loaded');
}
