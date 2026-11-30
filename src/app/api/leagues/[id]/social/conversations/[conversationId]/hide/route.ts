import type { NextRequest } from 'next/server';

import { hideConversation } from '@/server/leagues/social/socialConversationCommands';

import { withLeagueSocialRoute } from '../../../socialRoute';

type Params = { params: Promise<{ id: string; conversationId: string }> };

export async function POST(request: NextRequest, { params }: Params) {
  return withLeagueSocialRoute(request, params, ({ leagueId, userId, params: route }) =>
    hideConversation(leagueId, userId, route.conversationId)
  );
}
