const BASE = 'http://statly.invalid';

// Resolve like the browser will, so `/\host` and tab tricks that browsers read as `//host` are rejected.
// Return the input, not the normalized path: `/..//host` resolves on-site but normalizes to `//host`.
export function toSafeRedirect(url?: string): string | undefined {
  if (!url?.startsWith('/')) return undefined;
  try {
    return new URL(url, BASE).origin === BASE ? url : undefined;
  } catch {
    return undefined;
  }
}

/** Link to `path`, carrying a same-site `next` destination so switching auth pages keeps it. */
export function withSafeNext(path: string, next?: string): string {
  const destination = toSafeRedirect(next);
  return destination ? `${path}?next=${encodeURIComponent(destination)}` : path;
}

/**
 * The sign-in path that returns to `pathname` with the page's query kept, for a server page that
 * finds no session. The login page still vets `next` with `toSafeRedirect`.
 */
export function loginRedirectPath(
  pathname: string,
  searchParams: Record<string, string | string[] | undefined>
): string {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(searchParams)) {
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) {
      query.append(name, item);
    }
  }
  const search = query.toString();
  return `/login?next=${encodeURIComponent(search ? `${pathname}?${search}` : pathname)}`;
}
