import Link from 'next/link';

import './tradeStory.css';

import { ShareButton } from '@/components/ui/ShareButton';

import { ClubBadge } from './ClubBadge';
import { tradePageTitle } from './tradeTitle';
import { TradeName } from './ReadAs';
import { TradeCollage } from './TradeCollage';
import { TradeDetails } from './TradeDetails';
import { TradeLineage } from './TradeLineage';
import { TradePageNotice } from './TradePageNotice';
import { TradePlayerCards } from './TradePlayerCards';
import { TradeScarf } from './TradeScarf';
import { TradeValueLine } from './TradeValueLine';
import {
  bidSharesByPickId,
  checkpointText,
  inSentence,
  isProjection,
  netText,
  storyClubNames,
  tradeStoriesHref,
  tradeStoryHref,
  type AflTradePageModel,
  headline,
} from './tradePageModel';

// The headline lives with the page model so the share card can use it without this page's CSS.
export { headline };

/**
 * The trade page (statlyaus/Statly#789): values, not letter grades. A scarf timeline, the trade's
 * details and players, and the lineage map (on public pages, directly under the hero). It is private unless the model's source says public,
 * which only the public reader's owner-approved bundle does.
 */
export function AflTradeStoryPage({ model }: { model: AflTradePageModel }) {
  const { story, throughSeason, bidMatches } = model;
  const audience = model.source.audience;
  // The public layout already provides the page's <main>.
  const Shell = audience === 'public' ? 'div' : 'main';
  const clubNames = storyClubNames(story);
  const shares = bidSharesByPickId(bidMatches);
  const pendingNow = [...story.nets.tradeAlone, ...story.nets.withNextMoves].some(
    ({ pendingCount }) => pendingCount > 0
  );
  // The at-trade view is starred too when a leg's at-trade value is not in yet.
  const pendingAtTrade = story.nets.tradeAlone.some(({ atTrade }) => atTrade.pendingCount > 0);

  return (
    <div className="afl-trade-story min-h-screen" data-surface="paper">
      <Shell className="mx-auto w-full max-w-6xl px-4 pt-5 pb-16 sm:px-6">
        <TradePageNotice source={model.source} />
        {/* The Share button sits in the page's top bar, beside where the reader is (Apple HIG,
            Collaboration and sharing). Private pages are not for sharing, so they have none. */}
        <div className="mb-3 flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
          <nav aria-label="Breadcrumb" className="ts-small text-muted-foreground">
            <Link href={tradeStoriesHref(audience)} className="underline underline-offset-2">
              {audience === 'public' ? 'AFL trades' : 'Private trades'}
            </Link>{' '}
            / {story.trade.year} / <TradeName clubs={story.trade.clubs} />
          </nav>
          {audience === 'public' ? (
            <ShareButton
              title={tradePageTitle(story)}
              text={`${headline(model)}.`}
              url={tradeStoryHref(story.trade.id, 'public')}
            />
          ) : null}
        </div>

        {audience === 'public' ? (
          <>
            <TradeCollage story={story} headline={headline(model)} />
            {/* Public pages lead with where the trade went, straight under the hero. */}
            <TradeLineage story={story} bidMatches={bidMatches} audience={audience} />
          </>
        ) : null}
        <header>
          {audience === 'public' ? null : (
            <>
              <h1 className="max-w-[24ch] text-balance font-sans ts-head font-semibold">
                {headline(model)}
              </h1>
              <p className="mt-1 ts-body text-muted-foreground">
                <TradeName clubs={story.trade.clubs} /> trade, {story.trade.year}
              </p>
            </>
          )}
          {audience === 'public' ? null : (
            <ul className="mt-4 flex flex-wrap gap-2.5" aria-label="Each club’s net on this trade">
              {story.nets.tradeAlone.map((net) => (
                <li
                  key={net.clubId}
                  className="flex items-center gap-2.5 border border-border bg-card px-3.5 py-2"
                >
                  <ClubBadge clubName={net.clubName} named />
                  <b className="ts-net font-semibold tabular-nums text-foreground">
                    {netText(net)}
                  </b>
                  <span className="ts-small text-muted-foreground">{net.clubName}</span>
                </li>
              ))}
            </ul>
          )}
          <ul className="mt-3 grid gap-1.5" aria-label="What each club gave">
            {story.sides.map((side) => (
              <li key={side.clubId} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <ClubBadge clubName={side.clubName} named />
                <b className="font-semibold">{side.clubName} gave</b>
                <span>{side.gave.map(({ label }) => inSentence(label)).join(', ')}</span>
              </li>
            ))}
          </ul>
          {/* The public page explains PAV once, under the trade tree above. */}
          {audience === 'public' ? null : (
            <p className="mt-3 max-w-[68ch] text-muted-foreground">
              Values are PAV (Player Approximate Value) value lines at{' '}
              {checkpointText(story.checkpoint)}: what each player has given the club that drafted
              or traded for him, plus what a stint still open is expected to add. A pick whose draft
              is to come is valued at its slot, less the chance it is never used.
            </p>
          )}
        </header>

        <div className="mt-6">
          <TradeScarf story={story} throughSeason={throughSeason} />
        </div>

        {/* Keyed by trade: a client navigation to another trade starts at its latest point. */}
        <TradeValueLine key={story.trade.id} nets={story.nets.tradeAlone} />
        <TradeDetails story={story} clubNames={clubNames} shares={shares} audience={audience} />
        <TradePlayerCards story={story} shares={shares} />
        {audience === 'public' ? null : (
          <TradeLineage story={story} bidMatches={bidMatches} audience={audience} />
        )}

        <footer className="mt-10 max-w-[80ch] space-y-1 ts-small text-muted-foreground">
          <p>A pick used to match a bid is worth its share of the player.</p>
          {pendingNow ? (
            <p>* Totals leave out values not in yet, so they will move.</p>
          ) : pendingAtTrade ? (
            <p>* Totals leave out values not in yet.</p>
          ) : null}
          {isProjection(story) ? (
            <p>
              No season has been played since this trade, so every value is a projection: a
              player&apos;s from his PAV before it, a pick&apos;s from its slot.
            </p>
          ) : null}
          <p>Clubs appear in their colours; Statly does not use club logos.</p>
        </footer>
      </Shell>
    </div>
  );
}
