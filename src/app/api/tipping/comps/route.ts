import type { NextRequest } from 'next/server';

import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { createTippingComp } from '@/server/tipping/compCommands';
import { loadMyTippingComps } from '@/server/tipping/readModels';

import {
  badBody,
  readJsonBody,
  tippingFailure,
  tippingJson,
  tippingUnauthorized,
} from '../tippingResponse';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/tipping/comps - the caller's comps with their place in each. */
export async function GET(request: NextRequest) {
  const userId = await getAuthenticatedUserId(request);
  if (!userId) return tippingUnauthorized();
  return tippingJson({ success: true, data: await loadMyTippingComps({ userId }) });
}

/** POST /api/tipping/comps - create a comp; the caller owns it and joins it. */
export async function POST(request: NextRequest) {
  const userId = await getAuthenticatedUserId(request);
  if (!userId) return tippingUnauthorized();
  const body = await readJsonBody(request);
  if (!body) return badBody();
  const result = await createTippingComp({
    userId,
    name: body.name,
    displayName: body.displayName,
    missedTip: body.missedTip,
    perfectRoundBonus: body.perfectRoundBonus,
    jokerEnabled: body.jokerEnabled,
    ownTips: body.ownTips,
  });
  if (!result.ok) return tippingFailure(result);
  return tippingJson({ success: true, data: result.data }, 201);
}
