import type { NextRequest } from 'next/server';

import { enforceSocialRateLimit } from '@/server/leagues/social/socialRateLimit';
import { resolveReportCase } from '@/server/leagues/social/socialReports';

import { readSocialJson, SOCIAL_MODERATION_LIMIT, withLeagueSocialRoute } from '../../socialRoute';

/** Removes the reported content or dismisses the reports on it. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withLeagueSocialRoute(request, params, async ({ leagueId, userId }) => {
    await enforceSocialRateLimit({ leagueId, userId, ...SOCIAL_MODERATION_LIMIT });
    return resolveReportCase(leagueId, userId, await readSocialJson(request));
  });
}
