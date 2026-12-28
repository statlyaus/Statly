import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { commonErrors, PRIVATE_NO_STORE_HEADERS } from '@/lib/apiResponse';
import { logger } from '@/lib/logger';
import { draftRealtimeDispatcher } from '@/server/draft/services/DraftRealtimeDispatcher';
import { announceMemberChange } from '@/server/leagues/memberActivity';
import { withRequestTracing } from '@/lib/requestTracing';
import { prisma } from '@/lib/prisma';
import type { LeagueMember } from '@/types/leagues';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { listActiveLeagueMembers, type LeagueMembershipListItem } from '@/lib/leagueMembership';
import { getLeagueMembershipAccess } from '@/server/leagues/membership';
import {
  removeLeagueMember,
  transferLeagueOwnership,
  updateLeagueMember,
  type MemberCommandFailureCode,
  type MemberCommandInput,
  type UpdateLeagueMemberInput,
  type UpdateMemberFailureCode,
} from '@/server/leagues/memberCommands';

// GET /api/leagues/[id]/members - Get league members
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const { id: leagueId } = await params;
  const tracer = withRequestTracing(req, { endpoint: 'league-members', leagueId });

  try {
    if (process.env.NODE_ENV !== 'production' && leagueId === 'development-league-id') {
      const now = Date.now();
      const developmentMembers: LeagueMember[] = [
        {
          id: 'development-member-1',
          userId: 'statly-dev-tester',
          teamName: 'Development Champions',
          role: 'owner' as const,
        },
        ...Array.from({ length: 11 }, (_, index) => ({
          id: `development-bot-member-${index + 1}`,
          userId: `development-bot-user-${index + 1}`,
          teamName: `Development Team ${index + 1}`,
          role: 'member' as const,
        })),
      ].map((member, index) => ({
        ...member,
        leagueId,
        joinedAt: new Date(now - index * 86400000).toISOString(),
        isActive: true,
      }));

      tracer.complete(200, { memberCount: developmentMembers.length });
      return NextResponse.json(
        { success: true, data: developmentMembers },
        { headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const userId = await getAuthenticatedUserId(req);
    if (!userId) {
      return commonErrors.unauthorized('Must be logged in');
    }

    // Prisma owns leagues. A league with no Prisma row is legacy data and is not found; the
    // Firestore copy never decides whether a league exists or who belongs to it.
    const league = await prisma.league.findUnique({
      where: { id: leagueId },
      select: { id: true },
    });
    if (!league) {
      return commonErrors.notFound('League not found');
    }

    const access = await getLeagueMembershipAccess(leagueId, userId);
    if (!access.isMember) {
      return commonErrors.forbidden('Not a member of this league');
    }

    const members = (await listActiveLeagueMembers(leagueId)).map(toApiLeagueMember);

    tracer.complete(200, { memberCount: members.length });
    return NextResponse.json(
      { success: true, data: members },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  } catch (error) {
    tracer.error(error instanceof Error ? error : new Error(String(error)), 500);
    return commonErrors.internalServerError('Failed to fetch league members');
  }
}

// POST /api/leagues/[id]/members - Update or remove a member, or transfer ownership
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const { id: leagueId } = await params;
  const tracer = withRequestTracing(req, { endpoint: 'league-member-action', leagueId });

  try {
    const body = await req.json();
    const userId = await getAuthenticatedUserId(req);

    if (!userId) {
      return commonErrors.unauthorized('Must be logged in');
    }

    const { action, targetUserId, updates } = body;

    if (!['updateMember', 'removeMember', 'transferOwnership'].includes(action)) {
      return NextResponse.json({ success: false, error: 'Invalid action' }, { status: 400 });
    }

    const commandInput = { leagueId, actorUserId: userId, targetUserId };
    if (action === 'removeMember') {
      return handleRemoveMember(commandInput, tracer);
    }
    if (action === 'transferOwnership') {
      return handleTransferOwnership(commandInput, tracer);
    }

    return handleUpdateMember(
      { ...commandInput, teamName: updates?.teamName, role: updates?.role },
      tracer
    );
  } catch (error) {
    tracer.error(error instanceof Error ? error : new Error(String(error)), 500);
    return commonErrors.internalServerError('Failed to process member action');
  }
}

async function handleUpdateMember(
  input: UpdateLeagueMemberInput,
  tracer: ReturnType<typeof withRequestTracing>
) {
  const result = await updateLeagueMember(input);
  if (!result.ok) return memberCommandFailure(result);

  tracer.complete(200, { action: 'member-updated' });
  return NextResponse.json({ success: true, data: result.data });
}

async function handleRemoveMember(
  input: MemberCommandInput,
  tracer: ReturnType<typeof withRequestTracing>
) {
  const result = await removeLeagueMember(input);
  if (!result.ok) return memberCommandFailure(result);

  await evictRemovedMemberSockets({
    leagueId: input.leagueId,
    draftId: result.data.draftId,
    userId: result.data.removedUserId,
  });
  await announceMemberChange({
    leagueId: input.leagueId,
    memberId: result.data.member.id,
    teamName: result.data.member.teamName,
    change: result.data.left ? 'left' : 'removed',
    at: result.data.leftAt,
  });

  tracer.complete(200, { action: 'member-removed' });
  return NextResponse.json({
    success: true,
    message: 'Member removed successfully',
    data: {
      removedUserId: result.data.removedUserId,
      memberCount: result.data.memberCount,
      ...(result.data.inviteCode && { inviteCode: result.data.inviteCode }),
    },
  });
}

/**
 * Runs after the removal has committed. The removed manager's open sockets leave the league's draft
 * and social rooms, so the live feed stops with the membership. Best-effort: a failure is logged and
 * never fails the removal, because every read, join and command still checks membership itself.
 */
async function evictRemovedMemberSockets(input: {
  leagueId: string;
  draftId: string | null;
  userId: string;
}): Promise<void> {
  // Without a draft there is no draft room; the social broadcast drops non-members from its room.
  if (!input.draftId) return;
  try {
    await draftRealtimeDispatcher.publishMemberRemoved({ ...input, draftId: input.draftId });
  } catch (error) {
    logger.warn('Failed to evict a removed member from live league rooms', {
      leagueId: input.leagueId,
      draftId: input.draftId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

async function handleTransferOwnership(
  input: MemberCommandInput,
  tracer: ReturnType<typeof withRequestTracing>
) {
  const result = await transferLeagueOwnership(input);
  if (!result.ok) return memberCommandFailure(result);

  tracer.complete(200, { action: 'ownership-transferred' });
  return NextResponse.json({
    success: true,
    message: 'Ownership transferred successfully',
  });
}

const MEMBER_COMMAND_STATUS: Record<MemberCommandFailureCode | UpdateMemberFailureCode, number> = {
  'league-not-found': 404,
  forbidden: 403,
  'member-not-found': 404,
  'owner-cannot-be-removed': 400,
  'draft-started': 409,
  'competition-published': 409,
  'team-name-taken': 400,
  'team-name-not-allowed': 400,
};

function memberCommandFailure(result: {
  code: MemberCommandFailureCode | UpdateMemberFailureCode;
  message: string;
}) {
  return NextResponse.json(
    { success: false, error: result.message, code: result.code },
    { status: MEMBER_COMMAND_STATUS[result.code] }
  );
}

function toApiLeagueMember(member: LeagueMembershipListItem): LeagueMember {
  return {
    id: member.id,
    leagueId: member.leagueId,
    userId: member.userId,
    role: member.role as LeagueMember['role'],
    teamName: member.teamName,
    joinedAt: toIsoDate(member.joinedAt),
    ...(member.leftAt ? { leftAt: toIsoDate(member.leftAt) } : {}),
    isActive: member.isActive,
  };
}

function toIsoDate(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate?: unknown }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return typeof value === 'string' ? value : '';
}
