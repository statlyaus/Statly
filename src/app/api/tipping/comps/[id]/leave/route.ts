import type { NextRequest } from 'next/server';

import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { leaveTippingComp } from '@/server/tipping/compCommands';

import { tippingFailure, tippingJson, tippingUnauthorized } from '../../../tippingResponse';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/tipping/comps/:id/leave - leave a comp; the owner leaves only as its last member. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getAuthenticatedUserId(request);
  if (!userId) return tippingUnauthorized();
  const { id } = await params;
  const result = await leaveTippingComp({ userId, compId: id });
  if (!result.ok) return tippingFailure(result);
  return tippingJson({ success: true, data: result.data });
}
