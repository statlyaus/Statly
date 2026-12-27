import { PremadeImage } from '@/components/ui/PremadeImage';

import './marketHero.css';

/**
 * The top of the home page (owner's concept E, 2026-11-16): "Every October, footy goes to market."
 * A vintage cut-out collage of a high mark over a stadium, a price chart behind it and pit traders
 * in front. The pictures were generated with AI and show invented people; the owner chose not to
 * caption them (2026-11-17). The art is decoration (owner, 2026-12-02), so screen readers skip it and
 * go straight to the heading and the words under it. On load the leaper climbs into the mark and the
 * traders pump their slips (owner, 2026-11-18); with reduced motion everything stays still. The
 * record deal is a trade slip further down the page (`RecordBanner`), not in it (owner, 2026-11-18).
 * The "AFL stories / The trade period" rule over it was dropped (owner, 2026-12-05), so the art
 * starts at the stage's top edge.
 *
 * Only the stadium loads eagerly. The other cut-outs are lazy, so React does not preload them ahead of
 * the stylesheet; on a phone they sit below the words, and on a desktop they load as soon as the page
 * is laid out.
 */

const ART = '/Assets/stories/market';
const LAYERS = `${ART}/layers`;
const TRADER_ARMS = ['a', 'b', 'c', 'd', 'e'] as const;

export function TradeMarketHero({ headingId }: { headingId: string }) {
  return (
    <div className="mh-stage">
      {/* eslint-disable @next/next/no-img-element -- SVG chart placed by share of the stage */}
      <div className="mh-art" aria-hidden="true">
        <img
          className="mh-chart"
          src={`${ART}/price-chart.svg`}
          alt=""
          width={1400}
          height={520}
          loading="lazy"
        />
        <PremadeImage
          set="market"
          className="mh-stadium"
          src={`${ART}/stadium.webp`}
          width={1200}
          height={896}
          sizes="(max-width: 640px) 100vw, 760px"
          priority
        />
        {/* Paper puppets cut by Scripts/design/slice-market-hero.mjs; at rest they make the original cut-outs. */}
        <div className="mh-mark">
          <PremadeImage
            set="market"
            className="mh-layer"
            src={`${LAYERS}/mark-base.webp`}
            width={848}
            height={1264}
            sizes="(max-width: 640px) 60vw, 460px"
          />
          <div className="mh-layer mh-leap">
            <div className="mh-layer mh-hang">
              <PremadeImage
                set="market"
                className="mh-layer"
                src={`${LAYERS}/mark-leaper.webp`}
                width={848}
                height={1264}
                sizes="(max-width: 640px) 60vw, 460px"
              />
              <div className="mh-layer mh-reach">
                <PremadeImage
                  set="market"
                  className="mh-layer mh-reach-hang"
                  src={`${LAYERS}/mark-arm.webp`}
                  width={848}
                  height={1264}
                  sizes="(max-width: 640px) 60vw, 460px"
                />
              </div>
            </div>
          </div>
        </div>
        <div className="mh-traders">
          <PremadeImage
            set="market"
            className="mh-layer"
            src={`${LAYERS}/traders-base.webp`}
            width={1264}
            height={848}
            sizes="(max-width: 640px) 90vw, 680px"
          />
          {TRADER_ARMS.map((arm) => (
            <PremadeImage
              key={arm}
              set="market"
              className={`mh-layer mh-pump mh-pump-${arm}`}
              src={`${LAYERS}/traders-arm-${arm}.webp`}
              width={1264}
              height={848}
              sizes="(max-width: 640px) 90vw, 680px"
            />
          ))}
        </div>
      </div>
      {/* eslint-enable @next/next/no-img-element */}
      <div className="mh-words">
        <h1 id={headingId} className="mh-title mh-label">
          Every October, footy goes to market.
        </h1>
        <p className="mh-lede">
          For a few weeks each October, clubs trade players and draft picks, some for future drafts,
          and the biggest deals often go in on the last day.
        </p>
      </div>
    </div>
  );
}
