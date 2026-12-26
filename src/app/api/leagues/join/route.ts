import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { commonErrors, PRIVATE_NO_STORE_HEADERS } from '@/lib/apiResponse';
import { rateLimitConfigs, withRateLimit } from '@/lib/rateLimit';
import { announceMemberChange } from '@/server/leagues/memberActivity';
import type { JoinLeagueRequest } from '@/types/leagues';
import { findPrismaLeagueIdByInviteCode, joinLeague } from '@/server/leagues/memberCommands';

export const runtime = 'nodejs';

// Invite codes are short, so guesses are rate limited per signed-in user.
const checkJoinRateLimit = withRateLimit(rateLimitConfigs.heavy);

function normalizeInviteCode(code: string): string {
  return code.replace(/[^a-z0-9]/gi, '').toUpperCase();
}

/**
 * Prisma owns membership, so a Prisma league is joined through the Prisma command. Returns `null`
 * when the league has no Prisma row, which the caller reports as not found.
 */
async function joinPrismaLeague(
  leagueId: string,
  inviteCode: string,
  userId: string,
  teamName: string | undefined,
  migrationSlotId: string | undefined
): Promise<NextResponse | null> {
  const result = await joinLeague({
    leagueId,
    inviteCode,
    userId,
    teamName,
    ...(migrationSlotId ? { migrationSlotId } : {}),
  });
  if (!result.ok) {
    if (result.code === 'league-not-found') return null;
    const isConflict =
      result.code === 'competition-published' ||
      result.code === 'slot-already-claimed' ||
      result.code === 'slot-selection-required';
    return NextResponse.json(
      {
        success: false,
        error: result.message,
        code: result.code,
        // The command answers this only for an active member, so the id reaches nobody else.
        ...(result.code === 'already-member' && { leagueId }),
      },
      {
        status: isConflict ? 409 : 400,
        headers: PRIVATE_NO_STORE_HEADERS,
      }
    );
  }

  await announceMemberChange({
    leagueId: result.data.league.id,
    memberId: result.data.member.id,
    teamName: result.data.member.teamName,
    change: 'joined',
    at: new Date(result.data.member.joinedAt),
  });

  return NextResponse.json(
    {
      success: true,
      data: {
        member: result.data.member,
        league: {
          id: result.data.league.id,
          name: result.data.league.name,
          code: result.data.league.inviteCode,
          draftDate: result.data.league.draftDate,
        },
      },
    },
    { status: 201, headers: PRIVATE_NO_STORE_HEADERS }
  );
}

// POST /api/leagues/join - Join league by code
export async function POST(req: NextRequest): Promise<NextResponse> {
  const userId = await getAuthenticatedUserId(req);
  if (!userId) {
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }

  const limit = await checkJoinRateLimit(req, { userId });
  if (!limit.success) {
    const response = NextResponse.json(
      {
        success: false,
        // 503 means the limiter itself is down, so the wait is not the person's doing.
        error:
          limit.status === 503
            ? 'You have not joined the league. Something is wrong at our end. Try again shortly.'
            : 'Too many join attempts. Wait a few minutes, then try again.',
      },
      { status: limit.status, headers: PRIVATE_NO_STORE_HEADERS }
    );
    for (const [name, value] of Object.entries(limit.headers)) response.headers.set(name, value);
    return response;
  }

  try {
    const body = (await req.json()) as JoinLeagueRequest;

    const { code, teamName, migrationSlotId } = body;

    if (!code || typeof code !== 'string') {
      return NextResponse.json(
        { success: false, error: 'League code is required' },
        { status: 400 }
      );
    }
    const normalizedCode = normalizeInviteCode(code);

    if (!normalizedCode) {
      return NextResponse.json(
        { success: false, error: 'League code is required' },
        { status: 400 }
      );
    }

    const requestedTeamName = typeof teamName === 'string' ? teamName : undefined;
    const requestedSlotId =
      typeof migrationSlotId === 'string' && migrationSlotId.trim()
        ? migrationSlotId.trim()
        : undefined;
    // Prisma owns membership: a code with no Prisma league is not found, never decided from Firestore.
    const prismaLeagueId = await findPrismaLeagueIdByInviteCode(normalizedCode);
    const prismaJoin =
      prismaLeagueId &&
      (await joinPrismaLeague(
        prismaLeagueId,
        normalizedCode,
        userId,
        requestedTeamName,
        requestedSlotId
      ));
    if (prismaJoin) {
      return prismaJoin;
    }

    return NextResponse.json(
      {
        success: false,
        error: `League with code "${normalizedCode}" not found.`,
      },
      { status: 400 }
    );
  } catch (error) {
    console.error('Error joining league:', error);
    return commonErrors.internalServerError('Failed to join league');
  }
}
