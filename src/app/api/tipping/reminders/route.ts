import type { NextRequest } from 'next/server';

import { rateLimitConfigs, withRateLimit } from '@/lib/rateLimit';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { setTipReminders } from '@/server/tipping/tipReminders';

import {
  badBody,
  readJsonBody,
  tippingFailure,
  tippingJson,
  tippingRateLimited,
  tippingUnauthorized,
} from '../tippingResponse';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const checkRateLimit = withRateLimit(rateLimitConfigs.api);

/** PUT /api/tipping/reminders { enabled } - turns the caller's own tip reminder emails on or off. */
export async function PUT(request: NextRequest) {
  const userId = await getAuthenticatedUserId(request);
  if (!userId) return tippingUnauthorized();
  const limit = await checkRateLimit(request, { userId });
  if (!limit.success) {
    return tippingRateLimited(limit, 'Too many tries. Wait a moment, then try again.');
  }
  const body = await readJsonBody(request);
  if (!body) return badBody();
  if (typeof body.enabled !== 'boolean') {
    return tippingFailure({
      code: 'invalid-input',
      message: 'Say whether reminders are on or off.',
    });
  }
  const result = await setTipReminders(userId, body.enabled);
  if (!result.ok) return tippingFailure(result);
  return tippingJson({ success: true, data: result.data });
}
