'use client';

// cspell:words Ballers Bayside Bazza Georgie Lachie Priya Tommo Torp
import Image from 'next/image';
import Link from 'next/link';
import { useId, useState } from 'react';
import { ArrowRight, Check, Minus } from 'lucide-react';

import { CategoryMatchupSpecimen } from '@/components/fantasyHome/CategoryMatchupSpecimen';
import { MoveDraftBoard } from '@/components/fantasyHome/MoveDraftBoard';
import { MoveScoreboard } from '@/components/fantasyHome/MoveScoreboard';
import { MoveSteps } from '@/components/fantasyHome/MoveSteps';
import { ProductFrontFooter, ProductFrontHeader } from '@/components/navigation/ProductFrontPage';
import { SkipToContentLink } from '@/components/navigation/SkipToContentLink';
import { StatlyProductBar } from '@/components/navigation/StatlyProductNav';
import { badgeStyles, buttonStyles, fieldStyles } from '@/components/ui/controlStyles';
import { MAX_KEEPER_COUNT } from '@/lib/keeperRules';
import { parseMigrationPaste } from '@/lib/leagues/migrationImport';
import {
  decodeMigrationImportHash,
  encodeMigrationImportHash,
} from '@/lib/leagues/migrationImportHash';
import { cn } from '@/lib/utils';
import { LEAGUE_CONSTRAINTS } from '@/types/leagues';
import {
  FANTASY_CATEGORIES,
  isSelectableFantasyCategory,
  type FantasyCategoryKey,
} from '@/types/fantasyCategories';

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

const categoryCount = (Object.keys(FANTASY_CATEGORIES) as FantasyCategoryKey[]).filter(
  isSelectableFantasyCategory
).length;
const { min: minCategories, max: maxCategories } = LEAGUE_CONSTRAINTS.categories;

const SETTINGS = [
  ['Categories', `${minCategories} to ${maxCategories}, from ${categoryCount}`],
  ['Ladder', 'Every category, or one result a round'],
  ['Draft', 'Snake or linear'],
  ['Keepers', `Up to ${MAX_KEEPER_COUNT} a team`],
  ['Waivers', 'Bidding budget or priority order'],
  ['Finals', '4, 6 or 8 teams'],
] as const;

const COMES_ACROSS = [
  'Team and coach names',
  'Last season’s premier and wooden spoon',
  'Squads and keepers',
] as const;
const STARTS_FRESH = [
  'Results and ladders from past seasons',
  'Custom scoring formulas',
  'Captains, which Statly doesn’t have',
] as const;

/**
 * Where an Ultimate Footy commissioner lands. The ladder they paste puts their league on the scoreboard, draft
 * board and matchup, and goes with them through sign-up to the new league form.
 */
export function UltimateFootyMovePage({ homeHref }: { readonly homeHref: string }) {
  const [ladder, setLadder] = useState('');
  const ladderId = useId();
  const pasted = parseMigrationPaste(ladder);
  // One team is someone still typing, and cannot fill a matchup.
  const isSample = pasted.length < 2;
  const importHash = isSample
    ? ''
    : encodeMigrationImportHash({
        teams: pasted.slice(0, MOST_TEAMS).map((team) => ({
          rank: team.prevFinishRank,
          teamName: team.teamName,
          coachName: team.placeholderCoach,
        })),
      });
  // Read back from the link, so the page shows the teams the new league form will get.
  const teams = decodeMigrationImportHash(importHash)?.slots ?? SAMPLE_TEAMS;
  const registerHref = `${REGISTER_HREF}${importHash}`;
  const signInHref = `${SIGN_IN_HREF}${importHash}`;
  const createLabel = isSample ? 'Create your league' : `Bring ${teams.length} teams across`;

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
        <section aria-labelledby="move-heading" className="ground-ink relative overflow-hidden">
          {/* The same picture, blurred, carries the sky and grass to the edges of a wide screen. */}
          <Image
            src="/Assets/fantasy/scoreboard.webp"
            alt=""
            fill
            unoptimized
            className="hidden scale-110 object-cover blur-3xl min-[1500px]:block"
          />
          <div className="mx-auto grid max-w-6xl items-center px-4 pt-10 sm:px-6 lg:grid-cols-2 lg:gap-14 lg:px-10 lg:pb-28 lg:pt-32">
            <div className="relative z-10">
              <h1 id="move-heading" className="heading-hub">
                move your ultimate footy league.
              </h1>
              <p className="mt-4 text-base leading-relaxed sm:text-lg">
                Paste your ladder and it goes up on the board. It’s free.
              </p>

              <label htmlFor={ladderId} className="mt-6 block text-sm font-semibold">
                Your ladder
              </label>
              <textarea
                id={ladderId}
                value={ladder}
                onChange={(event) => setLadder(event.target.value)}
                rows={5}
                spellCheck={false}
                placeholder={SAMPLE_LADDER.split('\n').slice(0, 4).join('\n')}
                className={cn(fieldStyles({ size: 'area' }), 'mt-2 block text-base')}
              />

              {pasted.length > MOST_TEAMS ? (
                <p role="status" className="mt-2 text-sm">
                  A Statly league has up to {MOST_TEAMS} teams, so this is the first {MOST_TEAMS}.
                </p>
              ) : null}

              <div className="mt-4 flex flex-wrap items-center gap-3">
                <Link
                  href={registerHref}
                  className={buttonStyles({ variant: 'primary', size: 'lg' })}
                >
                  {createLabel}
                  <ArrowRight className="size-5" aria-hidden="true" />
                </Link>
                <Link
                  href="/drafts/practice"
                  className={buttonStyles({ variant: 'outline', size: 'lg' })}
                >
                  Try a practice draft
                </Link>
              </div>
            </div>

            <MoveScoreboard teams={teams} isSample={isSample} />
          </div>
        </section>

        <div className="ground-white border-b border-border">
          <section
            aria-labelledby="draft-heading"
            className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-10 lg:pb-14 lg:pt-10"
          >
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 id="draft-heading" className="heading-section">
                  Draft night
                </h2>
                <p className="mt-2 text-base text-muted-foreground">
                  Keepers are on the board before the first live pick.
                </p>
              </div>
              <span className={badgeStyles({ tone: 'neutral', size: 'sm' })}>Sample picks</span>
            </div>
            <MoveDraftBoard teams={teams.map((team) => team.teamName)} />
          </section>

          <section
            aria-labelledby="steps-heading"
            className="mx-auto max-w-6xl px-4 pb-12 sm:px-6 lg:px-10 lg:pb-16"
          >
            <h2 id="steps-heading" className="heading-section">
              How to move
            </h2>
            <MoveSteps teamCount={teams.length} />
          </section>
        </div>

        <section
          aria-labelledby="rounds-heading"
          className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] items-start gap-8 px-4 py-12 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] lg:gap-14 lg:px-10 lg:py-16"
        >
          <div>
            <h2 id="rounds-heading" className="heading-section">
              Every round
            </h2>
            <p className="mt-2 text-base leading-relaxed text-muted-foreground">
              You play one team a round. More tackles than them wins tackles, and so on down the
              list.
            </p>
            <dl className="mt-6 border-t-2 border-foreground">
              {SETTINGS.map(([name, value]) => (
                <div
                  key={name}
                  className="flex items-baseline justify-between gap-6 border-b border-input py-4"
                >
                  <dt className="text-sm text-muted-foreground">{name}</dt>
                  <dd className="text-right font-display text-[0.9375rem] font-bold">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
          <CategoryMatchupSpecimen teams={[teams[0]!.teamName, teams[1]!.teamName]} />
        </section>

        <section
          aria-labelledby="across-heading"
          className="mx-auto max-w-6xl px-4 pb-12 sm:px-6 lg:px-10 lg:pb-16"
        >
          <h2 id="across-heading" className="heading-section">
            What comes across
          </h2>
          <div className="ground-white mt-6 grid border border-border md:grid-cols-2">
            {(
              [
                ['Comes with you', COMES_ACROSS, Check],
                ['Starts fresh', STARTS_FRESH, Minus],
              ] as const
            ).map(([title, items, Icon]) => (
              <div
                key={title}
                className="border-b border-border p-5 last:border-b-0 sm:p-6 md:border-b-0 md:border-r md:last:border-r-0"
              >
                <h3 className="heading-card">{title}</h3>
                <ul className="mt-4 space-y-3">
                  {items.map((item) => (
                    <li key={item} className="flex gap-3 text-base">
                      <Icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <section
          aria-labelledby="start-heading"
          className="ground-ink relative flex min-h-[30rem] overflow-hidden lg:items-center"
        >
          <Image
            src="/Assets/fantasy/oval.webp"
            alt=""
            fill
            unoptimized
            className="object-cover object-[78%_50%]"
          />
          <div className="relative mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 lg:px-10">
            <h2 id="start-heading" className="heading-hub max-w-lg">
              bring the league across.
            </h2>
            <Link
              href={registerHref}
              className={cn(buttonStyles({ variant: 'primary', size: 'lg' }), 'mt-6')}
            >
              {createLabel}
              <ArrowRight className="size-5" aria-hidden="true" />
            </Link>
          </div>
        </section>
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
