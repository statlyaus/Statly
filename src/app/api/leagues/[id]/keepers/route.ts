import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';

import { PRIVATE_NO_STORE_HEADERS } from '@/lib/apiResponse';
import { logger } from '@/lib/logger';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import {
  getLeagueKeepers,
  importPriorRosters,
  KeeperCommandError,
  saveTeamKeepers,
} from '@/server/leagues/keeperCommands';
import { LeagueBusyError } from '@/server/leagues/leagueRowLock';

export const runtime = 'nodejs';

function fail(error: string, status: number, code?: string): NextResponse {
  return NextResponse.json(
    { success: false, error, ...(code ? { code } : {}) },
    { status, headers: PRIVATE_NO_STORE_HEADERS }
  );
}

const SaveKeepersBodySchema = z.object({
  memberId: z.string().min(1).optional(),
  playerIds: z.array(z.string().min(1)),
});

const ImportPriorRostersBodySchema = z.object({
  applyAsKeepers: z.boolean().optional(),
  rosters: z
    .array(
      z
        .object({
          memberId: z.string().min(1).optional(),
          migrationSlotId: z.string().min(1).optional(),
          playerIds: z.array(z.string().min(1)),
        })
        .refine((entry) => Boolean(entry.memberId) !== Boolean(entry.migrationSlotId), {
          message: 'Specify either memberId or migrationSlotId.',
        })
    )
    .min(1),
});

// GET /api/leagues/[id]/keepers - Active season keeper configuration, eligible prior roster, and team keepers.
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const userId = await getAuthenticatedUserId(request);
    if (!userId) return fail('Unauthorized', 401);

    const { id: leagueId } = await params;
    const includePoolParam = request.nextUrl.searchParams.get('includePool');
    const includePool = includePoolParam === '1' || includePoolParam === 'true';
    const data = await getLeagueKeepers({
      leagueId,
      userId,
      ...(includePool ? { includePool: true } : {}),
    });
    return NextResponse.json({ success: true, data }, { headers: PRIVATE_NO_STORE_HEADERS });
  } catch (error) {
    if (error instanceof KeeperCommandError) {
      return fail(error.message, error.status, error.code);
    }
    logger.apiError('GET', '/api/leagues/[id]/keepers', error);
    return fail('Could not load keeper selections. Try again in a moment.', 500);
  }
}

// PUT /api/leagues/[id]/keepers - Save a team's keeper selections before draft start / lock deadline.
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const userId = await getAuthenticatedUserId(request);
    if (!userId) return fail('Unauthorized', 401);

    const parsed = SaveKeepersBodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return fail('Provide a list of player IDs to keep.', 400);
    }

    const { id: leagueId } = await params;
    const data = await saveTeamKeepers({
      leagueId,
      userId,
      targetMemberId: parsed.data.memberId,
      playerIds: parsed.data.playerIds,
    });
    return NextResponse.json({ success: true, data }, { headers: PRIVATE_NO_STORE_HEADERS });
  } catch (error) {
    if (error instanceof KeeperCommandError || error instanceof LeagueBusyError) {
      return fail(error.message, error.status, error.code);
    }
    logger.apiError('PUT', '/api/leagues/[id]/keepers', error);
    return fail("Your keeper selections weren't saved. Try again in a moment.", 500);
  }
}

// POST /api/leagues/[id]/keepers - Commissioner pre-draft import of prior-season rosters / keepers.
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const userId = await getAuthenticatedUserId(request);
    if (!userId) return fail('Unauthorized', 401);

    const parsed = ImportPriorRostersBodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return fail('Provide at least one team roster to import.', 400);
    }

    const { id: leagueId } = await params;
    const data = await importPriorRosters({
      leagueId,
      userId,
      applyAsKeepers: parsed.data.applyAsKeepers,
      rosters: parsed.data.rosters,
    });
    return NextResponse.json({ success: true, data }, { headers: PRIVATE_NO_STORE_HEADERS });
  } catch (error) {
    if (error instanceof KeeperCommandError || error instanceof LeagueBusyError) {
      return fail(error.message, error.status, error.code);
    }
    logger.apiError('POST', '/api/leagues/[id]/keepers', error);
    return fail("Prior-season rosters weren't imported. Try again in a moment.", 500);
  }
}
