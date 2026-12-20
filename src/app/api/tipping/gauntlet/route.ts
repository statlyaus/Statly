import type { NextRequest } from 'next/server';

import { rateLimitConfigs, withRateLimit } from '@/lib/rateLimit';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { loadGauntletView, saveGauntletPick } from '@/server/tipping/gauntlet';

import {
  badBody,
  readJsonBody,
  tippingFailure,
  tippingJson,
  tippingUnauthorized,
} from '../tippingResponse';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const checkGauntletRateLimit = withRateLimit(rateLimitConfigs.api);

function wholeNumber(value: string | null): number | undefined {
  return value !== null && /^\d{1,4}$/.test(value) ? Number(value) : undefined;
}

/** GET /api/tipping/gauntlet - caller's Gauntlet survival state and current round clubs. */
export async function GET(request: NextRequest) {
  const userId = await getAuthenticatedUserId(request);
  if (!userId) return tippingUnauthorized();
  const season = wholeNumber(request.nextUrl.searchParams.get('season'));
  const round = wholeNumber(request.nextUrl.searchParams.get('round'));
  const view = await loadGauntletView({ userId, season, round });
  if (!view) return tippingJson({ success: false, error: 'Round not found.' }, 404);
  return tippingJson({ success: true, data: view });
}

/** PUT /api/tipping/gauntlet - save or update the caller's Gauntlet club pick for one round. */
export async function PUT(request: NextRequest) {
  const userId = await getAuthenticatedUserId(request);
  if (!userId) return tippingUnauthorized();
  const limit = await checkGauntletRateLimit(request, { userId });
  if (!limit.success) {
    const response = tippingJson(
      { success: false, error: 'Too many save requests. Wait a moment, then try again.' },
      limit.status
    );
    for (const [name, value] of Object.entries(limit.headers)) response.headers.set(name, value);
    return response;
  }

  const body = await readJsonBody(request);
  if (!body) return badBody();
  const { season, round, matchUid, pickedClub } = body;
  if (
    typeof season !== 'number' ||
    !Number.isInteger(season) ||
    typeof round !== 'number' ||
    !Number.isInteger(round) ||
    typeof matchUid !== 'string' ||
    typeof pickedClub !== 'string'
  ) {
    return tippingJson(
      { success: false, error: 'Send a season, round, match and club for your Gauntlet pick.' },
      400
    );
  }

  const result = await saveGauntletPick({ userId, season, round, matchUid, pickedClub });
  if (!result.ok) return tippingFailure(result);
  const view = await loadGauntletView({ userId, season, round }).catch(() => null);
  return tippingJson({ success: true, data: { saved: result.data, gauntlet: view } });
}
