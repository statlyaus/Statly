import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { PRIVATE_NO_STORE_HEADERS } from '@/lib/apiResponse';
import { logger } from '@/lib/logger';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { getLeagueSettings, updateLeagueSettings } from '@/server/leagues/leagueSettingsService';
import { getLeagueMembershipAccess } from '@/server/leagues/membership';

async function authorizeLeagueSettingsRead(request: NextRequest, leagueId: string) {
  const userId = await getAuthenticatedUserId(request);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const access = await getLeagueMembershipAccess(leagueId, userId);
  if (!access.isMember) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  return null;
}

async function authorizeLeagueSettingsWrite(
  request: NextRequest,
  leagueId: string
): Promise<NextResponse | { actorMemberId: string | null }> {
  const userId = await getAuthenticatedUserId(request);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const access = await getLeagueMembershipAccess(leagueId, userId);
  if (!access.canManage) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  return { actorMemberId: access.memberId ?? null };
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const { id } = await params;
    if (!id) {
      return NextResponse.json({ error: 'League ID is required' }, { status: 400 });
    }

    const authError = await authorizeLeagueSettingsRead(request, id);
    if (authError) {
      return authError;
    }

    const result = await getLeagueSettings(id);
    if (!result.ok) {
      return NextResponse.json(result.body, { status: result.status });
    }

    return NextResponse.json(
      { success: true, data: result.data },
      { headers: PRIVATE_NO_STORE_HEADERS }
    );
  } catch (error) {
    logger.error('Error fetching league settings:', error);
    return NextResponse.json({ error: 'Failed to fetch league settings' }, { status: 500 });
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const { id } = await params;
    if (!id) {
      return NextResponse.json({ error: 'League ID is required' }, { status: 400 });
    }

    const writeAccess = await authorizeLeagueSettingsWrite(request, id);
    if (writeAccess instanceof NextResponse) {
      return writeAccess;
    }

    const body = (await request.json()) as Record<string, unknown>;
    const result = await updateLeagueSettings({
      leagueId: id,
      actorMemberId: writeAccess.actorMemberId,
      body,
    });
    if (!result.ok) {
      return NextResponse.json(result.body, { status: result.status });
    }

    return NextResponse.json({ success: true, data: result.data });
  } catch (error) {
    logger.error('Error updating league settings:', error);
    return NextResponse.json({ error: 'Failed to update league settings' }, { status: 500 });
  }
}
