import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';

import { logger } from '@/lib/logger';
import { withMetrics } from '@/lib/metrics';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { LeagueBusyError } from '@/server/leagues/leagueRowLock';
import { getLeagueMembershipAccess } from '@/server/leagues/membership';
import { resolveCanonicalPlayerId } from '@/server/players/playerIdentityService';
import {
  PrismaWaiverClaimStore,
  WaiverClaimStoreError,
} from '@/server/waivers/WaiverProcessingService';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const changeSchema = z.union([
  z.object({ claimId: z.string().min(1), dropPlayerId: z.string().min(1).nullable() }),
  z.object({ order: z.array(z.string().min(1)).min(1).max(200) }),
]);

/** The coach's own pending claims only: a commissioner may cancel a claim but not rewrite it. */
export const POST = withMetrics(
  async (req: NextRequest, { params }: { params: Promise<{ id: string }> }) => {
    try {
      const { id: leagueId } = await params;
      const userId = await getAuthenticatedUserId(req);
      if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

      const parsed = changeSchema.safeParse(await req.json().catch(() => null));
      if (!parsed.success) {
        return NextResponse.json({ error: 'Invalid claim change' }, { status: 400 });
      }
      const access = await getLeagueMembershipAccess(leagueId, userId);
      if (!access.isMember) {
        return NextResponse.json({ error: 'League membership required' }, { status: 403 });
      }

      let change = parsed.data;
      // Stored in the form submit stores, which a later bite or settlement looks for.
      if ('claimId' in change && change.dropPlayerId) {
        const dropPlayerId =
          (await resolveCanonicalPlayerId(change.dropPlayerId)) ?? change.dropPlayerId;
        change = { ...change, dropPlayerId };
      }
      await new PrismaWaiverClaimStore().updatePendingClaims({
        leagueId,
        memberId: access.memberId,
        change,
      });
      return NextResponse.json({ ok: true });
    } catch (err) {
      if (err instanceof LeagueBusyError) {
        return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
      }
      if (err instanceof WaiverClaimStoreError) {
        return NextResponse.json({ error: err.message, code: err.code }, { status: 409 });
      }
      logger.apiError('POST', '/api/leagues/[id]/waivers/update', err);
      return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
  },
  'POST /api/leagues/[id]/waivers/update'
);
