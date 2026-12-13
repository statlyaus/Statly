import { createPublicKey, verify, type JsonWebKey, type KeyObject } from 'node:crypto';

const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const VALID_ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);
const CLOCK_SKEW_SECONDS = 30;
const DEFAULT_JWKS_CACHE_MS = 300_000;
const JWKS_FETCH_TIMEOUT_MS = 5_000;

interface GoogleJwk extends JsonWebKey {
  kid?: string;
  kty?: string;
}

interface GoogleJwksCache {
  expiresAt: number;
  keys: Map<string, KeyObject>;
}

let cachedJwks: GoogleJwksCache | null = null;

function decodeBase64UrlJson(segment: string): Record<string, unknown> | null {
  try {
    const raw = Buffer.from(segment, 'base64url').toString('utf8');
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

function parseCacheMaxAgeMs(cacheControl: string | null): number {
  const match = /max-age=(\d+)/i.exec(cacheControl ?? '');
  if (!match) return DEFAULT_JWKS_CACHE_MS;
  const seconds = Number.parseInt(match[1] ?? '', 10);
  if (!Number.isFinite(seconds) || seconds <= 0) return DEFAULT_JWKS_CACHE_MS;
  return Math.min(seconds * 1000, 3_600_000);
}

async function loadGooglePublicKey(
  kid: string,
  nowMs: number,
  fetchFn: typeof fetch
): Promise<KeyObject | null> {
  if (cachedJwks && cachedJwks.expiresAt > nowMs) {
    const hit = cachedJwks.keys.get(kid);
    if (hit) return hit;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), JWKS_FETCH_TIMEOUT_MS);
  try {
    const response = await fetchFn(GOOGLE_JWKS_URL, {
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!response.ok) return null;
    const body = (await response.json()) as { keys?: GoogleJwk[] };
    if (!Array.isArray(body.keys)) return null;

    const keys = new Map<string, KeyObject>();
    for (const jwk of body.keys) {
      if (typeof jwk.kid === 'string' && jwk.kty === 'RSA') {
        try {
          keys.set(jwk.kid, createPublicKey({ key: jwk, format: 'jwk' }));
        } catch {
          // Ignore malformed JWK entries.
        }
      }
    }
    cachedJwks = {
      expiresAt: nowMs + parseCacheMaxAgeMs(response.headers.get('cache-control')),
      keys,
    };
    return keys.get(kid) ?? null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function clearGoogleOidcKeyCacheForTest(): void {
  cachedJwks = null;
}

export interface VerifyGoogleOidcOptions {
  token: string;
  expectedEmail: string;
  expectedAudience: string;
  nowMs?: number;
  fetchFn?: typeof fetch;
  resolvePublicKey?: (kid: string) => Promise<KeyObject | null>;
}

/**
 * Verifies a Google-signed OIDC RS256 ID token (such as one minted by Google Cloud Scheduler for
 * a dedicated invoker service account). Fails closed on any structural, signature, or claim error.
 */
export async function verifyGoogleOidcToken({
  token,
  expectedEmail,
  expectedAudience,
  nowMs = Date.now(),
  fetchFn = fetch,
  resolvePublicKey,
}: VerifyGoogleOidcOptions): Promise<boolean> {
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  if (!encodedHeader || !encodedPayload || !encodedSignature) return false;

  const header = decodeBase64UrlJson(encodedHeader);
  const payload = decodeBase64UrlJson(encodedPayload);
  if (!header || !payload) return false;

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return false;
  }

  const nowSeconds = Math.floor(nowMs / 1000);
  if (typeof payload.iss !== 'string' || !VALID_ISSUERS.has(payload.iss)) return false;
  if (payload.aud !== expectedAudience) return false;
  if (payload.email !== expectedEmail || payload.email_verified !== true) return false;
  if (typeof payload.exp !== 'number' || payload.exp <= nowSeconds - CLOCK_SKEW_SECONDS) {
    return false;
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSeconds + CLOCK_SKEW_SECONDS) {
    return false;
  }

  const publicKey = resolvePublicKey
    ? await resolvePublicKey(header.kid)
    : await loadGooglePublicKey(header.kid, nowMs, fetchFn);
  if (!publicKey) return false;

  try {
    const signingInput = Buffer.from(`${encodedHeader}.${encodedPayload}`, 'utf8');
    const signature = Buffer.from(encodedSignature, 'base64url');
    return verify('RSA-SHA256', signingInput, publicKey, signature);
  } catch {
    return false;
  }
}
