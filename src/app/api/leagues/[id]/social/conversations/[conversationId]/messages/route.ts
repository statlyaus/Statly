import type { NextRequest } from 'next/server';

import { sendConversationMessage } from '@/server/leagues/social/socialConversationCommands';
import { listConversationMessages } from '@/server/leagues/social/socialConversationQueries';
import { enforceSocialRateLimit } from '@/server/leagues/social/socialRateLimit';
import { parseSocialPageSize } from '@/server/leagues/social/socialValidation';

import { readSocialJson, SOCIAL_MESSAGE_LIMIT, withLeagueSocialRoute } from '../../../socialRoute';

type Params = { params: Promise<{ id: string; conversationId: string }> };

export async function GET(request: NextRequest, { params }: Params) {
  return withLeagueSocialRoute(request, params, ({ leagueId, userId, params: route }) =>
    listConversationMessages(leagueId, userId, route.conversationId, {
      cursor: request.nextUrl.searchParams.get('cursor'),
      limit: parseSocialPageSize(request.nextUrl.searchParams.get('limit')),
    })
  );
}

export async function POST(request: NextRequest, { params }: Params) {
  return withLeagueSocialRoute(
    request,
    params,
    async ({ leagueId, userId, params: route }) => {
      await enforceSocialRateLimit({ leagueId, userId, ...SOCIAL_MESSAGE_LIMIT });
      return sendConversationMessage(
        leagueId,
        userId,
        route.conversationId,
        await readSocialJson(request)
      );
    },
    201
  );
}
