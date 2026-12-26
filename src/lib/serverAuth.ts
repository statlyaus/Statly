import type { NextRequest } from 'next/server';
import { cookies, headers } from 'next/headers';
import { cache } from 'react';
import { SESSION_COOKIE_NAME } from '@/lib/authConstants';
import { adminAuth } from '@/lib/firebaseAdmin';
import {
  DEVELOPMENT_AUTH_COOKIE,
  DEVELOPMENT_AUTH_USER_ID,
  isServerDevelopmentAuthEnabled,
} from '@/lib/devAuth';

export interface ServerAuthCredentials {
  authorization?: string | null;
  developmentHeaderUserId?: string | null;
  developmentCookieUserId?: string | null;
  sessionCookie?: string | null;
}

function getBearerToken(authorization: string | null | undefined): string | null {
  const match = authorization?.trim().match(/^Bearer\s+(\S+)$/i);
  return match?.[1] ?? null;
}

function getDevelopmentUserId(credentials: ServerAuthCredentials): string | null {
  if (!isServerDevelopmentAuthEnabled()) return null;

  if (credentials.developmentHeaderUserId === DEVELOPMENT_AUTH_USER_ID) {
    return DEVELOPMENT_AUTH_USER_ID;
  }
  if (credentials.developmentCookieUserId === DEVELOPMENT_AUTH_USER_ID) {
    return DEVELOPMENT_AUTH_USER_ID;
  }

  const token = getBearerToken(credentials.authorization);
  if (token?.startsWith('dev:')) {
    return token.slice('dev:'.length) === DEVELOPMENT_AUTH_USER_ID
      ? DEVELOPMENT_AUTH_USER_ID
      : null;
  }

  const hasSuppliedCredential = Boolean(
    credentials.authorization ||
    credentials.sessionCookie ||
    credentials.developmentHeaderUserId ||
    credentials.developmentCookieUserId
  );
  if (hasSuppliedCredential) return null;

  // Local development only: a request with no credential at all is the scripted tester
  // (docs/architecture/authorization.md, Local development tier).
  return DEVELOPMENT_AUTH_USER_ID;
}

/**
 * Firebase Admin codes that mean the presented credential itself is bad: the caller is signed out.
 * Every other failure (a network error during the revocation lookup, an Admin credential or
 * configuration fault, an outage) means the check could not run. That must surface as an error, not
 * as a sign-out, or a signed-in browser is sent to /login and straight back again.
 */
const SIGNED_OUT_CREDENTIAL_ERROR_CODES = new Set([
  'auth/argument-error',
  'auth/id-token-expired',
  'auth/id-token-revoked',
  'auth/invalid-id-token',
  'auth/session-cookie-expired',
  'auth/session-cookie-revoked',
  'auth/user-disabled',
  'auth/user-not-found',
]);

function signedOutOrRethrow(error: unknown): null {
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === 'string' && SIGNED_OUT_CREDENTIAL_ERROR_CODES.has(code)) return null;
  throw error;
}

/**
 * A token that passed the full check (signature and revocation) is trusted again for up to a minute,
 * so an authenticated page does not make a Firebase backend call per request. Revoking a user
 * therefore takes effect within a minute. Failures are never cached.
 */
const VERIFIED_TOKEN_CACHE_MS = 60_000;
const VERIFIED_TOKEN_CACHE_MAX = 5_000;
const verifiedTokens = new Map<string, { uid: string; until: number }>();

async function validateFirebaseIdToken(token: string): Promise<string | null> {
  const now = Date.now();
  const cached = verifiedTokens.get(token);
  if (cached && cached.until > now) return cached.uid;
  try {
    const decoded = await adminAuth.verifyIdToken(token, true);
    const uid = decoded.uid ?? null;
    if (uid) {
      if (verifiedTokens.size >= VERIFIED_TOKEN_CACHE_MAX) verifiedTokens.clear();
      // Never past the token's own expiry.
      const expiresAt = typeof decoded.exp === 'number' ? decoded.exp * 1000 : Infinity;
      verifiedTokens.set(token, { uid, until: Math.min(now + VERIFIED_TOKEN_CACHE_MS, expiresAt) });
    }
    return uid;
  } catch (error) {
    verifiedTokens.delete(token);
    return signedOutOrRethrow(error);
  }
}

async function validateFirebaseSessionCookie(sessionCookie: string): Promise<string | null> {
  try {
    const decoded = await adminAuth.verifySessionCookie(sessionCookie, true);
    return decoded.uid ?? null;
  } catch (error) {
    return signedOutOrRethrow(error);
  }
}

/**
 * Resolve a server identity from normalized request credentials.
 *
 * Firebase ID tokens are the primary production credential. The session cookie is retained as a
 * migration fallback until every authenticated browser request uses the same-origin token transport.
 * Expected missing, expired, invalid, and revoked credentials resolve to null without noisy logging.
 * A verification that could not run (Firebase Admin unreachable or misconfigured) rejects instead.
 */
export async function resolveAuthenticatedUserId(
  credentials: ServerAuthCredentials
): Promise<string | null> {
  const developmentUserId = getDevelopmentUserId(credentials);
  if (developmentUserId) return developmentUserId;

  const token = getBearerToken(credentials.authorization);
  if (token) {
    return validateAuthToken(token);
  }

  if (!credentials.sessionCookie) return null;

  return validateFirebaseSessionCookie(credentials.sessionCookie);
}

/**
 * Resolve only a presented Firebase credential.
 *
 * Private development tools use this stricter boundary so enabling the credential-free local auth
 * fallback cannot make protected evidence readable without an authenticated browser session.
 */
export async function resolveExplicitAuthenticatedUserId(
  credentials: Pick<ServerAuthCredentials, 'authorization' | 'sessionCookie'>
): Promise<string | null> {
  const token = getBearerToken(credentials.authorization);
  if (token) return validateFirebaseIdToken(token);

  if (!credentials.sessionCookie) return null;
  return validateFirebaseSessionCookie(credentials.sessionCookie);
}

/** Verify one Firebase ID token, including revocation, without consulting fallback credentials. */
export async function validateAuthToken(token: string): Promise<string | null> {
  if (isServerDevelopmentAuthEnabled() && token.startsWith('dev:')) {
    return token.slice('dev:'.length) === DEVELOPMENT_AUTH_USER_ID
      ? DEVELOPMENT_AUTH_USER_ID
      : null;
  }

  return validateFirebaseIdToken(token);
}

/** Resolve identity for an App Router request. */
export async function getAuthenticatedUserId(request: NextRequest): Promise<string | null> {
  return resolveAuthenticatedUserId({
    authorization: request.headers.get('authorization'),
    developmentHeaderUserId: request.headers.get('x-auth-user'),
    developmentCookieUserId: request.cookies.get(DEVELOPMENT_AUTH_COOKIE)?.value,
    sessionCookie: request.cookies.get(SESSION_COOKIE_NAME)?.value,
  });
}

/**
 * Resolve identity from an App Router server component context.
 * Returns null for expected unauthenticated states so callers own redirect or fallback behavior,
 * and rejects when verification could not run so the error boundary shows it.
 * The layout, the page and its metadata share one check per request.
 */
export const getAuthenticatedUserIdFromServerContext = cache(async (): Promise<string | null> => {
  const [headerStore, cookieStore] = await Promise.all([headers(), cookies()]);

  return resolveAuthenticatedUserId({
    authorization: headerStore.get('authorization'),
    developmentHeaderUserId: headerStore.get('x-auth-user'),
    developmentCookieUserId: cookieStore.get(DEVELOPMENT_AUTH_COOKIE)?.value,
    sessionCookie: cookieStore.get(SESSION_COOKIE_NAME)?.value,
  });
});

/** Resolve a presented Firebase credential from an App Router server-component context. */
export async function getExplicitAuthenticatedUserIdFromServerContext(): Promise<string | null> {
  const [headerStore, cookieStore] = await Promise.all([headers(), cookies()]);

  return resolveExplicitAuthenticatedUserId({
    authorization: headerStore.get('authorization'),
    sessionCookie: cookieStore.get(SESSION_COOKIE_NAME)?.value,
  });
}
