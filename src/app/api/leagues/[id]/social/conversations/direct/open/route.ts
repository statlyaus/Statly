import type { NextRequest } from 'next/server';

import { reopenDirectConversation } from '@/server/leagues/social/socialConversationCommands';

import { readSocialJson, withLeagueSocialRoute } from '../../../socialRoute';

/**
 * Body `{ memberId }`: the existing DM with that coach, shown again if hidden, or null. It never
 * creates a DM and sends nothing, so only the social write ceiling applies, not the message limit.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withLeagueSocialRoute(request, params, async ({ leagueId, userId }) =>
    reopenDirectConversation(leagueId, userId, await readSocialJson(request))
  );
}
