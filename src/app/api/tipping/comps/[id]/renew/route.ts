import type { NextRequest } from 'next/server';

import { rateLimitConfigs, withRateLimit } from '@/lib/rateLimit';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { renewTippingComp } from '@/server/tipping/compCommands';

import {
  readJsonBody,
  tippingFailure,
  tippingJson,
  tippingUnauthorized,
} from '../../../tippingResponse';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const checkRateLimit = withRateLimit(rateLimitConfigs.api);

/**
 * POST /api/tipping/comps/:id/renew - the owner starts the comp again for next season with everyone
 * in it carried over. Body `{ name? }`; 201 with the new comp, or 200 with the existing renewal.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getAuthenticatedUserId(request);
  if (!userId) return tippingUnauthorized();
  const limit = await checkRateLimit(request, { userId });
  if (!limit.success) {
    const response = tippingJson(
      { success: false, error: 'Too many requests. Wait a moment, then try again.' },
      limit.status
    );
    for (const [name, value] of Object.entries(limit.headers)) response.headers.set(name, value);
    return response;
  }
  const { id } = await params;
  // The body is optional: no body keeps the comp's name.
  const body = (await readJsonBody(request)) ?? {};
  const result = await renewTippingComp({ userId, compId: id, name: body.name });
  if (!result.ok) return tippingFailure(result);
  return tippingJson({ success: true, data: result.data }, result.data.created ? 201 : 200);
}
