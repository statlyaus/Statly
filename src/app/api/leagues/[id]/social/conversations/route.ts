import type { NextRequest } from 'next/server';

import { listSocialConversations } from '@/server/leagues/social/socialConversationQueries';

import { withLeagueSocialRoute } from '../socialRoute';

/** League chat plus the member's DMs, each with its last message, unread count and change marker. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return withLeagueSocialRoute(request, params, ({ leagueId, userId }) =>
    listSocialConversations(leagueId, userId)
  );
}
