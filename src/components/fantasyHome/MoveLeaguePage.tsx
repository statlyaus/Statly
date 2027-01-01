'use client';

// cspell:words Ballers Bayside Bazza Georgie Lachie Priya Tommo Torp
import Link from 'next/link';
import { useId, useState } from 'react';
import { ArrowRight } from 'lucide-react';

import { StatlyWordmark } from '@/components/brand/StatlyWordmark';
import { COLUMNS, MoveDraftBoard } from '@/components/fantasyHome/MoveDraftBoard';
import { MoveClubroom } from '@/components/fantasyHome/MoveClubroom';
import { MoveSteps } from '@/components/fantasyHome/MoveSteps';
import { ProductFrontFooter, ProductFrontHeader } from '@/components/navigation/ProductFrontPage';
import { SkipToContentLink } from '@/components/navigation/SkipToContentLink';
import { StatlyProductBar } from '@/components/navigation/StatlyProductNav';
import { buttonStyles, fieldStyles } from '@/components/ui/controlStyles';
import { parseMigrationPaste, type ParsedMigrationSlot } from '@/lib/leagues/migrationImport';
import {
  decodeMigrationImportHash,
  encodeMigrationImportHash,
} from '@/lib/leagues/migrationImportHash';
import { cn } from '@/lib/utils';

const SIGN_IN_HREF = '/login?next=%2Fleagues%2Fnew';
const REGISTER_HREF = '/register?next=%2Fleagues%2Fnew';

/** The most teams the new league form takes. A test holds the two together. */
export const MOST_TEAMS = 18;

const SAMPLE_LADDER = `Bayside Ballers - Lachie
Third Man Up - Tommo
Torp From Fifty - Jess
Sausage Roll FC - Priya
Hospital Handballs - Dan
Mids Only - Georgie
Don’t Argue - Mick
Spoon Collectors - Bazza`;

/** The link that takes a pasted ladder to the new league form. */
function toImportHash(ladder: readonly ParsedMigrationSlot[]) {
  // A ladder is in finishing order, so places that are missing or repeated are counted down instead.
  const places = new Set(ladder.map((team) => team.prevFinishRank));
  const isNumbered = places.size === ladder.length && !places.has(null);
  const teams = ladder.map((team, index) => ({
    rank: (isNumbered && team.prevFinishRank) || index + 1,
    teamName: team.teamName,
    coachName: team.placeholderCoach,
  }));
  // Sorted before the cut, so a ladder pasted from the bottom up keeps its top teams.
  teams.sort((left, right) => left.rank - right.rank);
  return encodeMigrationImportHash({ teams: teams.slice(0, MOST_TEAMS) });
}

/** Read back from the link, so the page shows the teams the new league form will get. */
const teamsIn = (importHash: string) => decodeMigrationImportHash(importHash)?.slots ?? [];
const SAMPLE_TEAMS = teamsIn(toImportHash(parseMigrationPaste(SAMPLE_LADDER)));

/**
 * Where a commissioner moving a league from another site lands. The ladder they paste fills the
 * clubroom and the draft board, and goes with them through sign-up to the new league form.
 */
export function MoveLeaguePage({ homeHref }: { readonly homeHref: string }) {
  const [ladder, setLadder] = useState('');
  const ladderId = useId();
  const hintId = useId();
  const pasted = parseMigrationPaste(ladder);
  const pastedHash = toImportHash(pasted);
  const decoded = teamsIn(pastedHash);
  // One team is someone still typing, and cannot fill a league.
  const isSample = decoded.length < 2;
  const teams = isSample ? SAMPLE_TEAMS : decoded;
  const importHash = isSample ? '' : pastedHash;
  const registerHref = `${REGISTER_HREF}${importHash}`;
  const signInHref = `${SIGN_IN_HREF}${importHash}`;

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
              Bring your league to <StatlyWordmark size="inline" />
            </h1>

            <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-6 lg:mt-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
              <div data-rounded="" className="ground-white flex flex-col rounded-2xl p-4 sm:p-6">
                <label htmlFor={ladderId} className="heading-card">
                  Last season’s ladder
                </label>
                <p id={hintId} className="mt-1 text-sm text-muted-foreground">
                  One team a line, with the coach after a dash.
                </p>
                <textarea
                  id={ladderId}
                  aria-describedby={hintId}
                  value={ladder}
                  onChange={(event) => setLadder(event.target.value)}
                  rows={8}
                  wrap="off"
                  spellCheck={false}
                  placeholder={SAMPLE_LADDER}
                  className={cn(
                    fieldStyles({ size: 'area' }),
                    'mt-4 min-h-66 flex-1 resize-none p-4 text-base leading-8'
                  )}
                />
                <Link
                  href={registerHref}
                  className={cn(buttonStyles({ variant: 'primary', size: 'lg' }), 'mt-4 w-full')}
                >
                  Create your league
                  <ArrowRight className="size-5" aria-hidden="true" />
                </Link>
                <p className="mt-3 text-center text-sm text-muted-foreground">
                  Free for every team
                </p>
              </div>

              <MoveClubroom teams={teams} isSample={isSample} />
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

        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-10 lg:py-16">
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
              Create your league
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
