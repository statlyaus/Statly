import { createHash, timingSafeEqual } from 'node:crypto';

import type { NextRequest } from 'next/server';

import { verifyGoogleOidcToken } from './googleOidcAuth';

// Shared authorization for cron endpoints.
// Outside local development, callers must present either:
//   1. `Authorization: Bearer <CRON_SECRET>` (manual/operator or Netlify trigger), or
//   2. a verified Google OIDC ID token minted by Cloud Scheduler for
//      `CRON_SCHEDULER_SERVICE_ACCOUNT` targeting `CRON_OIDC_AUDIENCE`.
// Fails closed when neither credential is configured or valid. Query strings are never accepted.

function presentedSecret(req: NextRequest): string | null {
  const bearer = /^Bearer\s+(\S.*)$/i.exec(req.headers.get('authorization') ?? '');
  return bearer?.[1]?.trim() || null;
}

// Hash both sides so the comparison is constant-time regardless of input length.
function secretsMatch(presented: string, expected: string): boolean {
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(presented), digest(expected));
}

export function isCronRequestAuthorized(req: NextRequest): boolean {
  const configured = process.env.CRON_SECRET?.trim();
  if (!configured) {
    return process.env.NODE_ENV === 'development';
  }
  const presented = presentedSecret(req);
  return presented !== null && secretsMatch(presented, configured);
}

/**
 * Authorizes a scheduled job request via CRON_SECRET first, then falls back to Google Cloud
 * Scheduler OIDC ID token verification when `CRON_SCHEDULER_SERVICE_ACCOUNT` and
 * `CRON_OIDC_AUDIENCE` are configured.
 */
export async function isCronOrSchedulerAuthorized(req: NextRequest): Promise<boolean> {
  const configuredSecret = process.env.CRON_SECRET?.trim();
  const schedulerEmail = process.env.CRON_SCHEDULER_SERVICE_ACCOUNT?.trim();
  const oidcAudience = process.env.CRON_OIDC_AUDIENCE?.trim();

  if (!configuredSecret && !(schedulerEmail && oidcAudience)) {
    return process.env.NODE_ENV === 'development';
  }

  const presented = presentedSecret(req);
  if (!presented) return false;

  if (configuredSecret && secretsMatch(presented, configuredSecret)) {
    return true;
  }

  if (schedulerEmail && oidcAudience) {
    return verifyGoogleOidcToken({
      token: presented,
      expectedEmail: schedulerEmail,
      expectedAudience: oidcAudience,
    });
  }

  return false;
}
