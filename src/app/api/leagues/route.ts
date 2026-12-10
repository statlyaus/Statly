import { NextResponse, type NextRequest } from 'next/server';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import type { CreateLeagueRequest } from '@/types/leagues';
import { createLeague, LeagueCreationError } from '@/server/leagues/createLeagueService';

// POST /api/leagues - Create new league
export async function POST(req: NextRequest) {
  try {
    const userId = await getAuthenticatedUserId(req);
    if (!userId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const body = (await req.json()) as CreateLeagueRequest;
    const creation = await createLeague({ userId, input: body });

    return NextResponse.json(
      {
        success: true,
        data: creation.league,
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof LeagueCreationError) {
      return NextResponse.json(
        { success: false, error: error.message, code: error.code },
        { status: error.status }
      );
    }
    if (error instanceof SyntaxError) {
      return NextResponse.json(
        { success: false, error: 'Request body must be valid JSON' },
        { status: 400 }
      );
    }
    console.error('Error creating league:', error);
    return NextResponse.json({ success: false, error: 'Failed to create league' }, { status: 500 });
  }
}
