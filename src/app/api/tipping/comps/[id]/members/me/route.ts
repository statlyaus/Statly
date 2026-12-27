import type { NextRequest } from 'next/server';

import { rateLimitConfigs, withRateLimit } from '@/lib/rateLimit';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { renameTippingMember, setOwnTippingTips } from '@/server/tipping/compCommands';

import {
  badBody,
  readJsonBody,
  tippingFailure,
  tippingJson,
  tippingRateLimited,
  tippingUnauthorized,
} from '../../../../tippingResponse';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const checkRateLimit = withRateLimit(rateLimitConfigs.api);

/**
 * PATCH /api/tipping/comps/:id/members/me - a member changes their own name in this comp, or with
 * `ownTips` whether they pick its tips apart from their usual ones.
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getAuthenticatedUserId(request);
  if (!userId) return tippingUnauthorized();
  const limit = await checkRateLimit(request, { userId });
  if (!limit.success) {
    return tippingRateLimited(limit, 'Too many tries. Wait a moment, then try again.');
  }
  const { id } = await params;
  const body = await readJsonBody(request);
  if (!body) return badBody();
  const result =
    'ownTips' in body
      ? await setOwnTippingTips({ userId, compId: id, ownTips: body.ownTips })
      : await renameTippingMember({ userId, compId: id, displayName: body.displayName });
  if (!result.ok) return tippingFailure(result);
  return tippingJson({ success: true, data: result.data });
}
