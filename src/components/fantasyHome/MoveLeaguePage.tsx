'use client';

// cspell:words Ballers Bayside Bazza Georgie Lachie Priya Tommo Torp
import Link from 'next/link';
import { useId, useState } from 'react';
import { ArrowRight } from 'lucide-react';

import { MoveSettings } from '@/components/fantasyHome/MoveSettings';
import { COLUMNS, MoveDraftBoard } from '@/components/fantasyHome/MoveDraftBoard';
import { MoveScoreboard, SHEET_FOOT, SHEET_HEAD } from '@/components/fantasyHome/MoveScoreboard';
import { MoveSteps } from '@/components/fantasyHome/MoveSteps';
import { ProductFrontFooter, ProductFrontHeader } from '@/components/navigation/ProductFrontPage';
import { SkipToContentLink } from '@/components/navigation/SkipToContentLink';
import { StatlyProductBar } from '@/components/navigation/StatlyProductNav';
import { buttonStyles, focusOutline } from '@/components/ui/controlStyles';
import { parseMigrationPaste } from '@/lib/leagues/migrationImport';
import {
  decodeMigrationImportHash,
  encodeMigrationImportHash,
} from '@/lib/leagues/migrationImportHash';
import { cn } from '@/lib/utils';

const SIGN_IN_HREF = '/login?next=%2Fleagues%2Fnew';
const REGISTER_HREF = '/register?next=%2Fleagues%2Fnew';

/** The most teams the new league form takes. A test holds the two together. */
export const MOST_TEAMS = 18;

const SAMPLE_LADDER = `1. Bayside Ballers - Lachie
2. Third Man Up - Tommo
3. Torp From Fifty - Jess
4. Sausage Roll FC - Priya
5. Hospital Handballs - Dan
6. Mids Only - Georgie
7. Don’t Argue - Mick
8. Spoon Collectors - Bazza`;
const SAMPLE_TEAMS = parseMigrationPaste(SAMPLE_LADDER);

/**
 * Where a commissioner moving a league from another site lands. The ladder they paste fills the league table and the draft
 * board, and goes with them through sign-up to the new league form.
 */
export function MoveLeaguePage({ homeHref }: { readonly homeHref: string }) {
  const [ladder, setLadder] = useState('');
  const ladderId = useId();
  const hintId = useId();
  const pasted = parseMigrationPaste(ladder);
  const pastedHash = encodeMigrationImportHash({
    teams: pasted.slice(0, MOST_TEAMS).map((team) => ({
      rank: team.prevFinishRank,
      teamName: team.teamName,
      coachName: team.placeholderCoach,
    })),
  });
  // Read back from the link, so the page shows the teams the new league form will get.
  const decoded = decodeMigrationImportHash(pastedHash)?.slots ?? [];
  // One team is someone still typing, and cannot fill a league.
  const isSample = decoded.length < 2;
  const teams = isSample ? SAMPLE_TEAMS : decoded;
  const importHash = isSample ? '' : pastedHash;
  const registerHref = `${REGISTER_HREF}${importHash}`;
  const signInHref = `${SIGN_IN_HREF}${importHash}`;
  const createLabel = isSample ? 'Create your league' : `Create this ${teams.length}-team league`;

  return (
    <div data-product="fantasy" className="flex min-h-dvh flex-col bg-muted text-foreground">
      <SkipToContentLink />

      <StatlyProductBar current="fantasy" currentHref={homeHref} />
      <ProductFrontHeader
        product="Fantasy"
        homeHref={homeHref}
        joinHref="/leagues/join"
        signInHref={signInHref}
      />

      <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
        <section aria-labelledby="move-heading" className="ground-cobalt">
          <div className="mx-auto max-w-6xl px-4 pt-10 pb-12 sm:px-6 lg:px-10 lg:pt-14 lg:pb-16">
            <h1 id="move-heading" className="heading-hub">
              bring your league to statly.
            </h1>
            <p className="mt-4 max-w-3xl text-base leading-relaxed text-pretty sm:text-lg">
              Paste your ladder and your teams and coaches are already in the league when you create
              it.
            </p>

            <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-6 lg:mt-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
              <div className="ground-white flex flex-col">
                <div className={cn(SHEET_HEAD, 'flex flex-col justify-center')}>
                  <label htmlFor={ladderId} className="heading-card">
                    Last season’s ladder
                  </label>
                  <p id={hintId} className="text-sm text-muted-foreground">
                    One team a line, with the coach after a dash.
                  </p>
                </div>
                {/* Ruled at the table's row height, so each line sits level with its team. */}
                <textarea
                  id={ladderId}
                  aria-describedby={hintId}
                  value={ladder}
                  onChange={(event) => setLadder(event.target.value)}
                  rows={6}
                  wrap="off"
                  spellCheck={false}
                  placeholder={SAMPLE_LADDER}
                  className={cn(
                    'block field-sizing-content max-h-110 min-h-66 w-full flex-1 resize-none bg-[linear-gradient(transparent_calc(100%-1px),var(--border)_0)] bg-local bg-size-[100%_2.75rem] px-4 text-base leading-11 text-foreground placeholder:text-field-placeholder sm:px-5',
                    focusOutline
                  )}
                />
                <div className={cn(SHEET_FOOT, 'flex items-center')}>
                  <Link
                    href={registerHref}
                    className={cn(
                      buttonStyles({ variant: 'primary', size: 'lg' }),
                      'w-full max-sm:px-3'
                    )}
                  >
                    {createLabel}
                    <ArrowRight className="size-5" aria-hidden="true" />
                  </Link>
                </div>
              </div>

              <MoveScoreboard teams={teams} isSample={isSample} />
            </div>
            <p role="status" className="text-sm not-empty:mt-4">
              {pasted.length > MOST_TEAMS
                ? `Statly leagues have up to ${MOST_TEAMS} teams, so only the first ${MOST_TEAMS} are here.`
                : null}
            </p>
          </div>
        </section>

        <section aria-labelledby="draft-heading" className="ground-white border-b border-border">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-10 lg:py-16">
            <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
              <div>
                <h2 id="draft-heading" className="heading-section">
                  Keeper draft
                </h2>
                <p className="mt-2 text-base text-pretty text-muted-foreground">
                  Kept players use up a team’s first picks.
                  {teams.length > COLUMNS ? ` These are your first ${COLUMNS} teams.` : ''}
                </p>
              </div>
              <Link href="/drafts/practice" className={buttonStyles({ variant: 'outline' })}>
                Try a practice draft
              </Link>
            </div>
            <MoveDraftBoard teams={teams.map((team) => team.teamName)} />
          </div>
        </section>

        <div className="mx-auto max-w-6xl space-y-16 px-4 py-12 sm:px-6 lg:space-y-20 lg:px-10 lg:py-16">
          <section aria-labelledby="settings-heading">
            <h2 id="settings-heading" className="heading-section">
              League settings
            </h2>
            <p className="mt-2 mb-6 text-base text-pretty text-muted-foreground">
              New leagues start with the circled settings. The commissioner can change them.
            </p>
            <MoveSettings />
          </section>
          <section aria-labelledby="steps-heading">
            <h2 id="steps-heading" className="heading-section mb-8">
              Moving your league
            </h2>
            <MoveSteps />
            <Link
              href={registerHref}
              className={buttonStyles({
                variant: 'primary',
                size: 'lg',
                className: 'mt-10 max-sm:w-full',
              })}
            >
              {createLabel}
              <ArrowRight className="size-5" aria-hidden="true" />
            </Link>
          </section>
        </div>
      </main>

      <ProductFrontFooter
        product="Fantasy"
        homeHref={homeHref}
        tagline="AFL fantasy leagues won on stat categories."
        links={[
          { label: 'Fantasy home', href: homeHref },
          { label: 'Join league', href: '/leagues/join' },
          { label: 'Practice draft', href: '/drafts/practice' },
        ]}
      />
    </div>
  );
}
