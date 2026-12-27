import type { NextRequest } from 'next/server';

import { rateLimitConfigs, withRateLimit } from '@/lib/rateLimit';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { joinTippingComp } from '@/server/tipping/compCommands';

import {
  badBody,
  readJsonBody,
  tippingFailure,
  tippingJson,
  tippingUnauthorized,
} from '../../tippingResponse';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Codes are short, so guesses are rate limited per signed-in user.
const checkRateLimit = withRateLimit(rateLimitConfigs.heavy);

/** POST /api/tipping/comps/join - join a comp by its code or a pasted invite link. */
export async function POST(request: NextRequest) {
  const userId = await getAuthenticatedUserId(request);
  if (!userId) return tippingUnauthorized();
  const limit = await checkRateLimit(request, { userId });
  if (!limit.success) {
    const response = tippingJson(
      {
        success: false,
        // 503 means the limiter itself is down, so the wait is not the person's doing.
        error:
          limit.status === 503
            ? 'Something is wrong at our end. Try again shortly.'
            : 'Too many tries. Wait a few minutes, then try again.',
      },
      limit.status
    );
    for (const [name, value] of Object.entries(limit.headers)) response.headers.set(name, value);
    return response;
  }
  const body = await readJsonBody(request);
  if (!body) return badBody();
  const result = await joinTippingComp({
    userId,
    code: body.code,
    displayName: body.displayName,
    ownTips: body.ownTips,
  });
  if (!result.ok) return tippingFailure(result);
  return tippingJson({ success: true, data: result.data }, 201);
}
