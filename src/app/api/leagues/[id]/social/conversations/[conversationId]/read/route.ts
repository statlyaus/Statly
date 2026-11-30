import type { NextRequest } from 'next/server';

import { markConversationRead } from '@/server/leagues/social/socialConversationCommands';

import { readSocialJson, withLeagueSocialRoute } from '../../../socialRoute';

type Params = { params: Promise<{ id: string; conversationId: string }> };

/** Body `{ sequence? }`: without one, read up to the conversation's newest event. */
export async function POST(request: NextRequest, { params }: Params) {
  return withLeagueSocialRoute(request, params, async ({ leagueId, userId, params: route }) =>
    markConversationRead(leagueId, userId, route.conversationId, await readSocialJson(request))
  );
}
