import type { NextRequest } from 'next/server';

import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { updateTippingComp } from '@/server/tipping/compCommands';
import { loadTippingCompView } from '@/server/tipping/readModels';

import {
  badBody,
  readJsonBody,
  tippingFailure,
  tippingJson,
  tippingUnauthorized,
} from '../../tippingResponse';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { params: Promise<{ id: string }> };

/** GET /api/tipping/comps/:id?round= - ladder and round picks; members only. */
export async function GET(request: NextRequest, { params }: Params) {
  const userId = await getAuthenticatedUserId(request);
  if (!userId) return tippingUnauthorized();
  const { id } = await params;
  const roundParam = request.nextUrl.searchParams.get('round');
  const round =
    roundParam !== null && /^\d{1,2}$/.test(roundParam) ? Number(roundParam) : undefined;
  const view = await loadTippingCompView({ userId, compId: id, round });
  if (!view) return tippingJson({ success: false, error: 'Comp not found.' }, 404);
  return tippingJson({ success: true, data: view });
}

/** PATCH /api/tipping/comps/:id - owner changes the name or, before the season, the rules. */
export async function PATCH(request: NextRequest, { params }: Params) {
  const userId = await getAuthenticatedUserId(request);
  if (!userId) return tippingUnauthorized();
  const { id } = await params;
  const body = await readJsonBody(request);
  if (!body) return badBody();
  const result = await updateTippingComp({
    userId,
    compId: id,
    name: body.name,
    missedTip: body.missedTip,
    perfectRoundBonus: body.perfectRoundBonus,
    jokerEnabled: body.jokerEnabled,
  });
  if (!result.ok) return tippingFailure(result);
  return tippingJson({ success: true, data: result.data });
}
