'use client';

// cspell:words Ballers Bayside Bazza Georgie Lachie Priya Tommo Torp
import Link from 'next/link';
import { useId, useState } from 'react';
import { ArrowRight } from 'lucide-react';

import { MoveComparison } from '@/components/fantasyHome/MoveComparison';
import { COLUMNS, MoveDraftBoard } from '@/components/fantasyHome/MoveDraftBoard';
import { MoveScoreboard } from '@/components/fantasyHome/MoveScoreboard';
import { MoveSteps } from '@/components/fantasyHome/MoveSteps';
import { ProductFrontFooter, ProductFrontHeader } from '@/components/navigation/ProductFrontPage';
import { SkipToContentLink } from '@/components/navigation/SkipToContentLink';
import { StatlyProductBar } from '@/components/navigation/StatlyProductNav';
import { buttonStyles, fieldStyles } from '@/components/ui/controlStyles';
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
 * Where an Ultimate Footy commissioner lands. The ladder they paste fills the league table and the draft
 * board, and goes with them through sign-up to the new league form.
 */
export function UltimateFootyMovePage({ homeHref }: { readonly homeHref: string }) {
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
  const createLabel = isSample
    ? 'Create your league'
    : `Create a league with these ${teams.length} teams`;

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
          <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-14 lg:px-10 lg:py-14">
            <div>
              <h1 id="move-heading" className="heading-hub">
                move your ultimate footy league.
              </h1>
              <p className="mt-4 text-base leading-relaxed text-pretty sm:text-lg">
                Paste your ladder and your teams and coaches are already in the league when you
                create it.
              </p>

              <label htmlFor={ladderId} className="mt-8 block font-display text-sm font-bold">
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
                rows={6}
                spellCheck={false}
                placeholder={SAMPLE_LADDER.split('\n').slice(0, 5).join('\n')}
                className={cn(fieldStyles({ size: 'area' }), 'mt-2 block text-base')}
              />
              <p role="status" className="text-sm not-empty:mt-2">
                {pasted.length > MOST_TEAMS
                  ? `Statly leagues have up to ${MOST_TEAMS} teams, so only the first ${MOST_TEAMS} are here.`
                  : null}
              </p>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                <Link
                  href={registerHref}
                  className={buttonStyles({
                    variant: 'primary',
                    size: 'lg',
                    className: 'max-sm:w-full',
                  })}
                >
                  {createLabel}
                  <ArrowRight className="size-5" aria-hidden="true" />
                </Link>
                <Link
                  href="/drafts/practice"
                  className={buttonStyles({
                    variant: 'outline',
                    size: 'lg',
                    className: 'max-sm:w-full',
                  })}
                >
                  Try a practice draft
                </Link>
              </div>
            </div>

            <MoveScoreboard teams={teams} isSample={isSample} />
          </div>
        </section>

        <section aria-labelledby="draft-heading" className="ground-white border-b border-border">
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-10 lg:py-16">
            <h2 id="draft-heading" className="heading-section">
              Keeper draft
            </h2>
            <p className="mt-2 text-base text-pretty text-muted-foreground">
              Kept players use up a team’s first picks.
              {teams.length > COLUMNS ? ` These are your first ${COLUMNS} teams.` : ''}
            </p>
            <MoveDraftBoard teams={teams.map((team) => team.teamName)} />
          </div>
        </section>

        <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-12 px-4 py-12 sm:px-6 lg:grid-cols-[minmax(0,1.85fr)_minmax(0,1fr)] lg:gap-14 lg:px-10 lg:py-16">
          <section aria-labelledby="comparison-heading">
            <h2 id="comparison-heading" className="heading-section mb-6">
              League settings compared
            </h2>
            <MoveComparison />
          </section>
          <section aria-labelledby="steps-heading">
            <h2 id="steps-heading" className="heading-section mb-6">
              Moving your league
            </h2>
            <MoveSteps />
            <Link
              href={registerHref}
              className={buttonStyles({ variant: 'primary', size: 'lg', className: 'mt-4 w-full' })}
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
        tagline="Statly is not connected to Ultimate Footy or the AFL."
        links={[
          { label: 'Fantasy home', href: homeHref },
          { label: 'Join league', href: '/leagues/join' },
          { label: 'Practice draft', href: '/drafts/practice' },
        ]}
      />
    </div>
  );
}
