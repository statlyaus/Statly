import type { NextRequest } from 'next/server';

import { rateLimitConfigs, withRateLimit } from '@/lib/rateLimit';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { clearJokerRound, setJokerRound } from '@/server/tipping/jokerCommands';

import {
  badBody,
  readJsonBody,
  tippingFailure,
  tippingJson,
  tippingUnauthorized,
} from '../tippingResponse';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const checkJokerRateLimit = withRateLimit(rateLimitConfigs.api);

/** PUT /api/tipping/joker - activate the caller's once-per-season Joker on an upcoming round. */
export async function PUT(request: NextRequest) {
  const userId = await getAuthenticatedUserId(request);
  if (!userId) return tippingUnauthorized();
  const limit = await checkJokerRateLimit(request, { userId });
  if (!limit.success) {
    const response = tippingJson(
      { success: false, error: 'Too many requests. Wait a moment, then try again.' },
      limit.status
    );
    for (const [name, value] of Object.entries(limit.headers)) response.headers.set(name, value);
    return response;
  }

  const body = await readJsonBody(request);
  if (!body) return badBody();
  const { season, round } = body;
  if (
    typeof season !== 'number' ||
    !Number.isInteger(season) ||
    typeof round !== 'number' ||
    !Number.isInteger(round)
  ) {
    return tippingJson({ success: false, error: 'Send a season and round.' }, 400);
  }

  const result = await setJokerRound({ userId, season, round });
  if (!result.ok) return tippingFailure(result);
  return tippingJson({ success: true, data: result.data });
}

/** DELETE /api/tipping/joker - cancel an unstarted Joker round for the season. */
export async function DELETE(request: NextRequest) {
  const userId = await getAuthenticatedUserId(request);
  if (!userId) return tippingUnauthorized();
  const body = await readJsonBody(request);
  if (!body) return badBody();
  const { season } = body;
  if (typeof season !== 'number' || !Number.isInteger(season)) {
    return tippingJson({ success: false, error: 'Send a season.' }, 400);
  }

  const result = await clearJokerRound({ userId, season });
  if (!result.ok) return tippingFailure(result);
  return tippingJson({ success: true, data: result.data });
}
