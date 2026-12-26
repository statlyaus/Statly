/* eslint-disable jsx-a11y/no-noninteractive-tabindex -- The sideways year band needs a named keyboard-scroll target. */
import { useId, type CSSProperties } from 'react';
import { preload } from 'react-dom';

import { STORY_COLLAGE_CLASS } from '@/components/aflStories/CameronMasthead';
import { GUERNSEY_SKETCH, GUERNSEY_VIEW_BOX } from '@/components/aflStories/guernseySketch';
import type { AflTradeStory } from '@/server/aflTradeIntelligence/valuation/realizedTradeStory';

import { TradeName } from './ReadAs';
import {
  clubStyle,
  formatPav,
  formatSigned,
  inSentence,
  isProjection,
  netText,
  TOO_EARLY,
  tooEarlyAt,
  tooEarlyToCall,
  tradeLeader,
  verdictTail,
} from './tradePageModel';
import { checkpointName } from './valueLineChart';

/**
 * The top of a public trade page (owner, 2026-11-16: every trade gets a collage). It is drawn from
 * the trade's own values and nothing else: each club's guernsey in its colours, its result on a taped
 * note, what it got, and a band of who was ahead at each point the value lines hold.
 */

type Asset = AflTradeStory['sides'][number]['received'][number];

/**
 * "Pick 13 → Conor Stone" when a pick became a player, "Pick 41 → 66% of Reef McInnes" when it was
 * spent on a bid; otherwise the asset's own label.
 */
function assetText(asset: Asset): string {
  const { outcome } = asset;
  const became =
    asset.assetKind !== 'pick'
      ? ''
      : outcome.kind === 'player'
        ? ` → ${outcome.playerName}`
        : outcome.kind === 'bid_share'
          ? ` → ${outcome.share >= 0.995 ? '' : `${Math.round(outcome.share * 100)}% of `}${outcome.playerName}`
          : '';
  return `${inSentence(asset.label)}${became}`;
}

const SHOWN = 4;
const level = (net: number) => Number(Math.abs(net).toFixed(1)) === 0;
const DEFS_END = '</defs>';

function buildScopedGuernseySprite(scopeId: string, symbolId: string): string {
  const scoped = GUERNSEY_SKETCH.replace(/id="(rough|jc|h1)"/g, `id="${scopeId}-$1"`).replace(
    /url\(#(rough|jc|h1)\)/g,
    `url(#${scopeId}-$1)`
  );
  const splitAt = scoped.indexOf(DEFS_END);
  if (splitAt === -1)
    return `<symbol id="${symbolId}" viewBox="${GUERNSEY_VIEW_BOX}">${scoped}</symbol>`;
  const defs = scoped.slice(0, splitAt + DEFS_END.length);
  const body = scoped.slice(splitAt + DEFS_END.length);
  return `${defs}<symbol id="${symbolId}" viewBox="${GUERNSEY_VIEW_BOX}">${body}</symbol>`;
}

function ClubGuernsey({ clubName, symbolId }: { clubName: string; symbolId: string }) {
  const style = clubStyle(clubName);
  return (
    <svg
      aria-hidden="true"
      className="tc-guernsey"
      viewBox={GUERNSEY_VIEW_BOX}
      style={{ '--g-fill': style.fill, '--g-trim': style.trim } as CSSProperties}
    >
      <use href={`#${symbolId}`} />
    </svg>
  );
}

/**
 * Who was ahead at each checkpoint, left to right, in the leader's colour. Not drawn while the trade
 * is too early to call: no point of it could name a club.
 */
function LeadBand({ story }: { story: AflTradeStory }) {
  const nets = story.nets.tradeAlone;
  const points = nets[0]?.line ?? [];
  if (points.length < 2 || tooEarlyToCall(nets)) return null;
  const stops = points.map(({ checkpoint }, index) => {
    const leader = nets.reduce((top, club) =>
      (club.line[index]?.net ?? -Infinity) > (top.line[index]?.net ?? -Infinity) ? club : top
    );
    const net = leader.line[index]?.net ?? 0;
    const tooEarly = tooEarlyAt(nets, index);
    const unled = tooEarly || level(net);
    const verdict = tooEarly ? TOO_EARLY : 'Level';
    return {
      key: `${checkpoint.kind}-${checkpoint.season}`,
      year: checkpoint.season,
      kind:
        checkpoint.kind === 'trade'
          ? 'The trade'
          : checkpoint.kind === 'draft'
            ? 'Draft'
            : 'Season',
      boxed: checkpoint.kind === 'trade',
      draft: checkpoint.kind === 'draft',
      text: unled ? verdict : `${leader.clubName} ${formatSigned(net)}`,
      // Read as when, then who led and by how much: the picture puts the year last and drops PAV.
      spoken: `${checkpointName(checkpoint)}: ${unled ? verdict.toLowerCase() : `${leader.clubName} ahead by ${formatPav(net)} PAV`}`,
      style: unled ? null : clubStyle(leader.clubName),
    };
  });
  return (
    // On a phone the band scrolls sideways, so a keyboard has to be able to reach it (WCAG 2.1.1),
    // as the scarf's timeline already can.
    <div
      className="tc-band-scroll ts-inset-focus"
      tabIndex={0}
      role="region"
      aria-label="Who was ahead. It scrolls sideways."
    >
      <ol
        className="tc-band"
        aria-label="Who was ahead, point by point"
        style={{ gridTemplateColumns: `repeat(${stops.length}, minmax(6.5rem, 1fr))` }}
      >
        {stops.map((stop, index) => (
          <li key={stop.key} className={index % 2 === 0 ? 'tc-stop tc-stop-up' : 'tc-stop'}>
            <span className="sr-only">{stop.spoken}</span>
            <span aria-hidden="true" className="tc-stop-words">
              <span className="sc-line-chapter">{stop.kind}</span>
              <span className="sc-hand tc-stop-lead">{stop.text}</span>
            </span>
            <span
              aria-hidden="true"
              className="tc-stop-year sc-label"
              style={{
                background: stop.style?.fill ?? 'var(--sc-grey)',
                borderColor: stop.style?.trim ?? 'var(--sc-grey)',
                color: stop.style?.ink ?? 'var(--sc-paper)',
              }}
            >
              <b className={stop.boxed ? 'tc-boxed' : undefined}>{stop.year}</b>
              {stop.draft ? <small>draft</small> : null}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The collage's paper texture, the `.sc` background in storyCollage.css. */
const PAPER_GRAIN = '/Assets/stories/cameron/paper-grain.svg';

export function TradeCollage({ story, headline }: { story: AflTradeStory; headline: string }) {
  // On a phone this header, painted with the paper grain, is the page's largest paint. The browser
  // only finds the grain inside the stylesheet, so it is asked for up front.
  preload(PAPER_GRAIN, { as: 'image', fetchPriority: 'high' });
  const scopeId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const guernseySymbolId = `${scopeId}-guernsey`;
  const nets = story.nets.tradeAlone;
  const leader = tradeLeader(story);
  const leaderStyle = leader ? clubStyle(leader.clubName) : null;
  return (
    // data-collage: the head is a story collage the owner is redesigning (ticket 06h); the brand
    // conformance check in tests/e2e/public-trades-brand.test.ts skips it.
    <header className={`${STORY_COLLAGE_CLASS} tc`} data-collage>
      <svg
        aria-hidden="true"
        width="0"
        height="0"
        className="pointer-events-none absolute overflow-hidden"
        // The owner's own sketch, shipped with the site: static markup, no user input.
        dangerouslySetInnerHTML={{ __html: buildScopedGuernseySprite(scopeId, guernseySymbolId) }}
      />
      <div className="sc-bar sc-label" style={{ fontSize: '0.9375rem' }}>
        <span>AFL trades · {story.trade.year}</span>
        <span>
          <TradeName clubs={story.trade.clubs} />
        </span>
      </div>
      <h1 className="sc-marker tc-title">
        {!leader || !leaderStyle ? (
          headline
        ) : (
          <>
            <span
              className="sc-tornB"
              style={{ background: leaderStyle.fill, color: leaderStyle.ink }}
            >
              {leader.clubName}
            </span>{' '}
            are ahead {verdictTail(story)}
          </>
        )}
      </h1>
      <ul className="tc-clubs" aria-label="Each club’s result and what it got">
        {story.sides.map((side, index) => {
          const net = nets.find(({ clubId }) => clubId === side.clubId);
          const more = side.received.length - SHOWN;
          return (
            <li key={side.clubId} className="tc-club">
              <span className="tc-hang" style={{ transform: `rotate(${index % 2 ? 5 : -5}deg)` }}>
                <span aria-hidden="true" className="sc-tape tc-tape" />
                <ClubGuernsey clubName={side.clubName} symbolId={guernseySymbolId} />
              </span>
              <div className="tc-club-words">
                <p className="sc-hand sc-hand-xl">{side.clubName}</p>
                {net ? (
                  <div className="sc-note tc-note">
                    <b className="sc-label">{netText(net)}</b>
                    <p className="sc-hand sc-hand-sm">
                      {isProjection(story) ? 'PAV projected' : 'PAV so far'}
                    </p>
                  </div>
                ) : null}
                <div className="tc-got">
                  <p className="sc-hand" style={{ color: 'var(--sc-red)' }}>
                    got
                  </p>
                  <ul>
                    {side.received.slice(0, SHOWN).map((asset) => (
                      <li key={asset.transferId}>{assetText(asset)}</li>
                    ))}
                    {more > 0 ? <li>and {more} more</li> : null}
                  </ul>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      <LeadBand story={story} />
    </header>
  );
}
