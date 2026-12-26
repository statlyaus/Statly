import { NextResponse, type NextRequest } from 'next/server';

import { PRIVATE_NO_STORE_HEADERS } from '@/lib/apiResponse';
import { rateLimitConfigs, withRateLimit } from '@/lib/rateLimit';
import { getLeagueInvitePreview } from '@/server/leagues/invitePreview';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const checkInvitePreviewLimit = withRateLimit(rateLimitConfigs.public);

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
): Promise<NextResponse> {
  const limit = await checkInvitePreviewLimit(req);
  if (!limit.success) {
    const response = NextResponse.json(
      {
        success: false,
        error: 'Too many invite lookups. Wait a moment, then try again.',
      },
      { status: limit.status, headers: PRIVATE_NO_STORE_HEADERS }
    );
    for (const [name, value] of Object.entries(limit.headers)) {
      response.headers.set(name, value);
    }
    return response;
  }

  try {
    const { code } = await context.params;
    const preview = await getLeagueInvitePreview(code ?? '');
    if (!preview) {
      return NextResponse.json(
        {
          success: false,
          error: 'Invite link not found or expired. Ask your commissioner for the latest link.',
        },
        { status: 404, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { success: true, data: preview },
      { status: 200, headers: PRIVATE_NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error('Error loading league invite preview:', error);
    return NextResponse.json(
      { success: false, error: 'Could not load league preview.' },
      { status: 500, headers: PRIVATE_NO_STORE_HEADERS }
    );
  }
}
