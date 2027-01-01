import type { NextRequest } from 'next/server';

import { setSocialMessageReaction } from '@/server/leagues/social/socialReactions';

import { readSocialJson, withLeagueSocialRoute } from '../../../socialRoute';

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; messageId: string }> }
) {
  return withLeagueSocialRoute(request, params, async ({ leagueId, userId, params: values }) =>
    setSocialMessageReaction(leagueId, userId, values.messageId, await readSocialJson(request))
  );
}
