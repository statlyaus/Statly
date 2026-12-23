import { STATLY_TIPPING_ORIGIN } from '@/lib/statlyOrigins';

function normalizeOrigin(value: string | null | undefined): string | null {
  if (!value) return null;

  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

/**
 * True when the browser's Origin is one this app is served on. Behind Cloud Run `request.url` holds
 * the container's bind address and the configured app origin is the Fantasy one, so the Tipping
 * hostname, which the same service answers, is named here.
 */
export function isSameOriginRequest(request: Request): boolean {
  const requestOrigin = normalizeOrigin(request.url);
  const suppliedOrigin = normalizeOrigin(request.headers.get('origin'));

  if (!requestOrigin || !suppliedOrigin) {
    return false;
  }

  const allowedOrigins = new Set(
    [requestOrigin, process.env.NEXT_PUBLIC_APP_ORIGIN, process.env.APP_URL, STATLY_TIPPING_ORIGIN]
      .map(normalizeOrigin)
      .filter((origin): origin is string => origin !== null)
  );

  return allowedOrigins.has(suppliedOrigin);
}
