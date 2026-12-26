import { getTeamName } from '@/lib/teamLogos';

/** `2027-R1-SYD-GEE` is at `/fixture/2027-r1-syd-gee`. */
export const matchHref = (matchUid: string) => `/fixture/${matchUid.toLowerCase()}`;

/** The match an address names, or null for an address no match can have. */
export function matchUidFromSlug(slug: string): string | null {
  return /^\d{4}-r\d{1,2}-[a-z]{2,4}-[a-z]{2,4}$/.test(slug) ? slug.toUpperCase() : null;
}

/** `western-bulldogs`, spelled as the club's AFL Trades address is. */
export const clubFixtureSlug = (club: string) =>
  getTeamName(club)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');
export const clubFixtureHref = (club: string) => `/fixture/clubs/${clubFixtureSlug(club)}`;
