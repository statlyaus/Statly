import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { BrandMasthead } from '@/components/brand/BrandMasthead';
import { CategoryMatchupSpecimen } from '@/components/fantasyHome/CategoryMatchupSpecimen';
import {
  FeatureBand,
  NumberedSteps,
  ProductFrontFooter,
  ProductFrontHeader,
  StartCard,
} from '@/components/navigation/ProductFrontPage';
import { SkipToContentLink } from '@/components/navigation/SkipToContentLink';
import { StatlyProductBar } from '@/components/navigation/StatlyProductNav';
import {
  STATLY_PUBLIC_ORIGIN,
  STATLY_TIPPING_ORIGIN,
} from '@/components/navigation/statlyProducts';
import { buttonStyles } from '@/components/ui/controlStyles';
import { FANTASY_CATEGORIES, REAL_DATA_NINE_CATEGORY_PRESET } from '@/types/fantasyCategories';

const SIGN_IN_HREF = '/login?next=%2Fdashboard';
const REGISTER_HREF = '/register?next=%2Fleagues%2Fnew';

const WORKFLOW_STEPS = [
  {
    title: 'Draft with your league',
    body: 'Live snake or linear draft with a pick queue. If your clock runs out, it picks from your queue for you.',
  },
  {
    title: 'Pick your 22 each round',
    body: 'Set your on-field team before the bounce, then pick up players off the waiver wire between rounds.',
  },
  {
    title: 'Win the categories',
    body: 'Build a balanced list, or punt one category and win more of the others.',
  },
] as const;

const FEATURE_CARDS = [
  {
    tag: 'Draft room',
    title: 'Picks survive a dropout',
    body: 'Each pick is saved the moment it’s made. Refresh, or switch to your phone mid-draft, and the board is where you left it.',
  },
  {
    tag: 'Waivers',
    title: 'Claims run every morning',
    body: 'Waiver claims process at 6 am Melbourne time. Leagues use rolling priority or a bidding budget.',
  },
  {
    tag: 'Commissioner',
    title: 'League settings in one place',
    body: 'Change the invite code, review trades, set waiver budgets, fix rosters and publish the fixture.',
  },
] as const;

export function FantasyHomePage({ homeHref = '/' }: { readonly homeHref?: string } = {}) {
  return (
    <div data-product="fantasy" className="flex min-h-dvh flex-col bg-muted text-foreground">
      <SkipToContentLink />

      <StatlyProductBar current="fantasy" currentHref={homeHref} />
      <ProductFrontHeader
        product="Fantasy"
        homeHref={homeHref}
        joinHref="/leagues/join"
        signInHref={SIGN_IN_HREF}
      />

      <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
        {/* Cobalt masthead with the hand-drawn Fantasy categories & tactics chalkboard */}
        <BrandMasthead
          variant="cobalt"
          illustrationSrc="/brand/masthead-fantasy.webp"
          illustrationClassName="opacity-60"
          ariaLabelledBy="fantasy-hero-heading"
        >
          <div className="mt-4 max-w-2xl space-y-4">
            <h1 id="fantasy-hero-heading" className="heading-hub text-balance">
              afl fantasy, won by categories.
            </h1>
            <p className="max-w-[54ch] font-sans text-base leading-relaxed text-pretty sm:text-lg xl:max-w-[48ch]">
              Draft a squad, set your lineup each round and play one opponent across nine stat
              categories, from goals and tackles to score involvements.
            </p>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href={REGISTER_HREF} className={buttonStyles({ variant: 'primary', size: 'lg' })}>
              Create a league
              <ArrowRight className="size-5" aria-hidden="true" />
            </Link>
            <Link href="/leagues/join" className={buttonStyles({ variant: 'outline', size: 'lg' })}>
              Join with invite code
            </Link>
            <Link href={SIGN_IN_HREF} className={buttonStyles({ variant: 'ghost', size: 'lg' })}>
              Sign in to your leagues
            </Link>
          </div>
        </BrandMasthead>

        {/* How it works + interactive 9-category scoreboard specimen */}
        <section
          aria-labelledby="how-it-works-heading"
          className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-10 lg:py-16"
        >
          <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] lg:gap-12">
            <div className="space-y-6">
              <div>
                <h2
                  id="how-it-works-heading"
                  className="heading-section text-balance text-foreground"
                >
                  Category head-to-head, round by round
                </h2>
                <p className="mt-3 font-sans text-base leading-relaxed text-muted-foreground">
                  Each category is its own contest: whoever gets more tackles wins tackles. Your
                  league chooses whether every category counts on the ladder, or only who won the
                  most categories that round.
                </p>
              </div>

              <NumberedSteps steps={WORKFLOW_STEPS} />

              <div className="ground-white border border-border bg-card p-4">
                <p className="font-display text-[0.6875rem] font-extrabold uppercase tracking-[0.1em] text-muted-foreground">
                  The nine default categories
                </p>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {REAL_DATA_NINE_CATEGORY_PRESET.map((key) => (
                    <li
                      key={key}
                      className="border border-border bg-muted px-2.5 py-1 font-sans text-xs font-semibold text-foreground"
                    >
                      {FANTASY_CATEGORIES[key].label}
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div>
              <CategoryMatchupSpecimen />
            </div>
          </div>
        </section>

        <FeatureBand
          id="league-features-heading"
          title="Running the league"
          cards={FEATURE_CARDS}
        />

        <StartCard
          id="get-started-heading"
          title="Start a league"
          body="Create a league and send your mates the invite code, or join one with a code from your commissioner."
          registerHref={REGISTER_HREF}
          signInHref={SIGN_IN_HREF}
        />
      </main>

      <ProductFrontFooter
        product="Fantasy"
        homeHref={homeHref}
        tagline="AFL fantasy leagues won on stat categories."
        links={[
          { label: 'Sign in', href: SIGN_IN_HREF },
          { label: 'Create account', href: '/register' },
          { label: 'Join league', href: '/leagues/join' },
          { label: 'Move from Ultimate Footy', href: '/ultimate-footy' },
          { label: 'Statly home', href: STATLY_PUBLIC_ORIGIN },
          { label: 'AFL Trades', href: `${STATLY_PUBLIC_ORIGIN}/afl` },
          { label: 'Statly Tipping', href: STATLY_TIPPING_ORIGIN },
        ]}
      />
    </div>
  );
}
