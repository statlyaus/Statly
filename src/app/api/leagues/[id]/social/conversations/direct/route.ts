import type { NextRequest } from 'next/server';

import { sendDirectMessage } from '@/server/leagues/social/socialConversationCommands';
import { enforceSocialRateLimit } from '@/server/leagues/social/socialRateLimit';

import { readSocialJson, SOCIAL_MESSAGE_LIMIT, withLeagueSocialRoute } from '../../socialRoute';

/** A message to a coach by league member id; the first one creates the DM. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withLeagueSocialRoute(
    request,
    params,
    async ({ leagueId, userId }) => {
      await enforceSocialRateLimit({ leagueId, userId, ...SOCIAL_MESSAGE_LIMIT });
      return sendDirectMessage(leagueId, userId, await readSocialJson(request));
    },
    201
  );
}
