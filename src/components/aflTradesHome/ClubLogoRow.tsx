import Link from 'next/link';

import { STORY_COLLAGE_CLASS } from '@/components/aflStories/CameronMasthead';
import '@/components/aflTradesHome/marketHero.css';
import { clubChainsHref, clubStyle } from '@/components/aflTradeStory/tradePageModel';
import { focusOutline } from '@/components/ui/controlStyles';
import { clubSquareBackground } from '@/lib/clubGuernseys';

/**
 * The home page's way in for a club fan (owner, 2026-12-04): under the hero, a badge for every club,
 * each a link to that club's trades. A badge is the club square drawn large and round (both guernsey
 * colours split on the diagonal, inside an ink edge), and these are Statly's drawings, not the clubs'
 * logos. The row is a `data-illustration`, so the brand check lets its drawings be round and wear
 * club colour.
 *
 * A small "Pick your club" label and the badges under it, spread across the page's column so the
 * first badge starts on the page's left edge and the last ends on its right (owner, 2026-12-05:
 * everything on one edge): one row of 18 on a wide screen (1280px and up), two of 9 on a laptop or
 * tablet, three of 6 on a phone. Apple's Collections guidance wants room around each item so its hover
 * and focus marks never cover a neighbour: the focus ring reaches 7px out and the halo 6px, so badges
 * keep at least 8px apart from the tablet up, and 18 in a row waits until there is room for that. Where a pointer can hover, a
 * badge's abbreviation shows only on hover or focus, in ink under the badge and never on its colour;
 * on a touch screen, with no hover, the abbreviations always show. On hover or focus a badge lifts
 * onto a hard ink shadow inside a sun halo (a see-through ring with no blur, as shadows stay hard);
 * with reduced motion nothing moves. The ground fades from the hero's white to the record deal's
 * paper (`.sc-fade-in`) and keeps the hero's edges (`.mh-edge`).
 */
export function ClubLogoRow({ clubs }: { clubs: readonly { clubId: string; name: string }[] }) {
  if (clubs.length === 0) return null;
  return (
    <div className={`${STORY_COLLAGE_CLASS} sc-fade-in`}>
      <nav
        aria-labelledby="club-logos"
        data-illustration
        className="mh-edge py-12 font-sans text-foreground sm:py-16 lg:py-20"
      >
        <h2
          id="club-logos"
          className="m-0 font-display text-[0.8125rem] font-semibold uppercase leading-none tracking-[0.14em] text-muted-foreground"
        >
          Pick your club
        </h2>
        <ul className="m-0 mt-5 grid list-none grid-cols-[repeat(6,auto)] justify-between gap-y-2 p-0 sm:grid-cols-[repeat(9,auto)] sm:gap-x-2 xl:grid-cols-[repeat(18,auto)]">
          {clubs.map(({ clubId, name }) => (
            <li key={clubId}>
              <Link
                href={clubChainsHref(clubId, name, 'public')}
                className={`group flex min-h-11 flex-col items-center gap-1.5 rounded-cut py-1 ${focusOutline}`}
              >
                <span
                  aria-hidden="true"
                  className="size-11 rounded-full border-2 border-foreground shadow-[0_0_0_var(--foreground),0_0_0_0_transparent] transition-[translate,box-shadow] duration-200 ease-out motion-safe:group-hover:-translate-y-1 group-hover:shadow-[0_4px_0_var(--foreground),0_0_0_6px_color-mix(in_srgb,var(--brand-sun)_55%,transparent)] motion-safe:group-focus-visible:-translate-y-1 group-focus-visible:shadow-[0_4px_0_var(--foreground),0_0_0_6px_color-mix(in_srgb,var(--brand-sun)_55%,transparent)] motion-reduce:transition-none sm:size-12"
                  style={{ background: clubSquareBackground(name) }}
                />
                <span
                  aria-hidden="true"
                  className="font-display text-xs font-extrabold tracking-wide text-muted-foreground transition-[color,opacity] duration-200 group-hover:text-foreground group-hover:opacity-100 group-focus-visible:text-foreground group-focus-visible:opacity-100 [@media(hover:hover)]:opacity-0"
                >
                  {clubStyle(name).abbreviation}
                </span>
                <span className="sr-only">{name}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
