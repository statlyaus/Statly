import type { Metadata } from 'next';
import { headers } from 'next/headers';

import { publicPageMetadata } from '@/app/siteMetadata';
import { logger } from '@/lib/logger';
import { rateLimitConfigs } from '@/lib/rateLimit';
import { leagueJoinUrl, STATLY_FANTASY_ORIGIN, STATLY_TIPPING_ORIGIN } from '@/lib/statlyOrigins';
import {
  getLeagueInvitePreview,
  type PublicLeagueInvitePreview,
} from '@/server/leagues/invitePreview';
import { getTippingInviteName } from '@/server/tipping/readModels';

/**
 * What an invite link shows when someone pastes it in a group chat. An unknown code, a caller over
 * the invite lookup limit and a failed lookup all give the general wording, never an error page.
 */

async function lookUp<T>(read: () => Promise<T | null>): Promise<T | null> {
  try {
    const limit = await rateLimitConfigs.public.check({ headers: await headers() });
    return limit.allowed ? await read() : null;
  } catch (error) {
    logger.error('Invite share card lookup failed', error);
    return null;
  }
}

function leagueInviteDescription({
  joinStatus,
  maxTeams,
  slots,
}: PublicLeagueInvitePreview): string {
  if (joinStatus !== 'open') return 'This AFL fantasy league is not taking new teams.';
  if (slots.some(({ status }) => status === 'UNCLAIMED')) {
    return 'Teams from your old league are waiting to be claimed. Pick yours and join.';
  }
  return `You're invited to a ${maxTeams}-team AFL fantasy league. Name your team and join.`;
}

const GENERAL_LEAGUE_CARD = {
  title: 'Join a league',
  description: 'Got an invite? Enter the code to join your AFL fantasy league on Statly.',
};

export async function leagueInviteMetadata(code: string | null): Promise<Metadata> {
  if (!code) {
    return publicPageMetadata({
      ...GENERAL_LEAGUE_CARD,
      path: `${STATLY_FANTASY_ORIGIN}/leagues/join`,
    });
  }

  const preview = await lookUp(() => getLeagueInvitePreview(code));
  // Codes stay out of search results. The card's address keeps the code even when the lookup fails,
  // because Facebook reads the card from that address.
  if (!preview) {
    return {
      ...publicPageMetadata({ ...GENERAL_LEAGUE_CARD, path: leagueJoinUrl(code) }),
      robots: { index: false },
    };
  }
  return {
    ...publicPageMetadata({
      title: `Join ${preview.leagueName} on Statly Fantasy`,
      description: leagueInviteDescription(preview),
      path: leagueJoinUrl(preview.inviteCode),
    }),
    title: 'Join a league',
    robots: { index: false },
  };
}

/**
 * The card for a tipping invite. The comps page needs an account, so a chat app following the link
 * lands on sign-in, and that page carries the card. `nextUrl` is where sign-in goes next.
 */
export async function tippingInviteMetadata(nextUrl: string | undefined): Promise<Metadata | null> {
  if (!nextUrl) return null;
  const destination = new URL(nextUrl, STATLY_TIPPING_ORIGIN);
  const code = destination.searchParams.get('code');
  if (destination.pathname !== '/tipping/comps' || !code) return null;

  const name = await lookUp(() => getTippingInviteName(code));
  const title = name ? `Join ${name} on Statly Tipping` : 'Join a tipping comp on Statly';
  const description = 'Tip the winner of every AFL match and see who tops your comp.';
  return {
    // No address: the invite link redirects here, and Facebook rejects a card that points back at it.
    openGraph: { title, description, siteName: 'Statly', type: 'website' },
    twitter: { card: 'summary', title, description },
    robots: { index: false },
  };
}
