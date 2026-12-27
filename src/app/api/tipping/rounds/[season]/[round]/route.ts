import type { NextRequest } from 'next/server';

import { logger } from '@/lib/logger';
import { rateLimitConfigs, withRateLimit } from '@/lib/rateLimit';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { loadTippingRound } from '@/server/tipping/readModels';
import { saveTips, type TipInput } from '@/server/tipping/tipCommands';

import {
  badBody,
  readJsonBody,
  tippingFailure,
  tippingJson,
  tippingRateLimited,
  tippingUnauthorized,
} from '../../../tippingResponse';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ season: string; round: string }> };

function parseRoundParams(season: string, round: string): { season: number; round: number } | null {
  const s = Number(season);
  const r = Number(round);
  return Number.isInteger(s) && Number.isInteger(r) && s >= 1897 && s <= 2100 && r >= 0 && r <= 40
    ? { season: s, round: r }
    : null;
}

function parseTips(value: unknown): TipInput[] | null {
  if (!Array.isArray(value)) return null;
  const tips: TipInput[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') return null;
    const { matchUid, pickedClub, margin } = item as Record<string, unknown>;
    if (typeof matchUid !== 'string' || typeof pickedClub !== 'string') return null;
    if (margin !== null && margin !== undefined && typeof margin !== 'number') return null;
    tips.push({ matchUid, pickedClub, margin: typeof margin === 'number' ? margin : null });
  }
  return tips;
}

/** GET /api/tipping/rounds/:season/:round - the caller's tip sheet for one round. */
export async function GET(request: NextRequest, { params }: Params) {
  const userId = await getAuthenticatedUserId(request);
  if (!userId) return tippingUnauthorized();
  const { season, round } = await params;
  const parsed = parseRoundParams(season, round);
  if (!parsed) return tippingJson({ success: false, error: 'Round not found.' }, 404);
  const view = await loadTippingRound({ userId, ...parsed });
  if (!view) return tippingJson({ success: false, error: 'Round not found.' }, 404);
  return tippingJson({ success: true, data: view });
}

const checkSaveRateLimit = withRateLimit(rateLimitConfigs.api);

/**
 * PUT /api/tipping/rounds/:season/:round - save the caller's usual tips, or with `compId` the tips for
 * that comp only; reports which landed and which did not.
 */
export async function PUT(request: NextRequest, { params }: Params) {
  const userId = await getAuthenticatedUserId(request);
  if (!userId) return tippingUnauthorized();
  const limit = await checkSaveRateLimit(request, { userId });
  if (!limit.success) {
    return tippingRateLimited(limit, 'Too many save requests. Wait a moment, then try again.');
  }
  const { season, round } = await params;
  const parsed = parseRoundParams(season, round);
  if (!parsed) return tippingJson({ success: false, error: 'Round not found.' }, 404);
  const body = await readJsonBody(request);
  if (!body) return badBody();
  const tips = parseTips(body.tips);
  if (!tips) return tippingJson({ success: false, error: 'Send tips as a list.' }, 400);

  const { compId } = body;
  if (compId !== undefined && typeof compId !== 'string') {
    return tippingJson({ success: false, error: 'Comp not found.' }, 404);
  }

  const result = await saveTips({ userId, ...parsed, tips, compId });
  if (!result.ok) return tippingFailure(result);
  // The tips are committed: a failed re-read must not report them as not saved. The sheet keeps
  // its own copy when `round` is null.
  const view = await loadTippingRound({ userId, ...parsed, compId }).catch((error: unknown) => {
    logger.error('tipping: round re-read failed after tips were saved', error, {
      season: parsed.season,
      round: parsed.round,
    });
    return null;
  });
  return tippingJson({
    success: true,
    data: { saved: result.saved, refused: result.refused, round: view },
  });
}
