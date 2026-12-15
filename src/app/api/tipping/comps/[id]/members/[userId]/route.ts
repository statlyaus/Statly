import type { NextRequest } from 'next/server';

import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { removeTippingMember } from '@/server/tipping/compCommands';

import { tippingFailure, tippingJson, tippingUnauthorized } from '../../../../tippingResponse';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** DELETE /api/tipping/comps/:id/members/:userId - owner removes a tipster; the code rotates. */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; userId: string }> }
) {
  const userId = await getAuthenticatedUserId(request);
  if (!userId) return tippingUnauthorized();
  const { id, userId: memberUserId } = await params;
  const result = await removeTippingMember({ userId, compId: id, memberUserId });
  if (!result.ok) return tippingFailure(result);
  return tippingJson({ success: true, data: result.data });
}
