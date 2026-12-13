'use client';

import type { CSSProperties } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { ClubBadge } from '@/components/aflTradeStory/ClubBadge';
import { focusOutline } from '@/components/ui/controlStyles';

import { CHART_HEIGHT, CHART_WIDTH } from './winsDeckDraw';
import type { WinsDeckCard } from './winsDeckModel';
import { useWinsDeckAnimation } from './useWinsDeckAnimation';
import { WinsDeckControls } from './WinsDeckControls';
import { WinsDeckValues } from './WinsDeckValues';

/**
 * The biggest wins as a deck that magnifies like the macOS Dock (owner, 2026-12-02): every card's
 * width is a smooth function of one focus point, which follows the pointer on a critically damped
 * spring and settles on the chosen card when the pointer leaves. The pointer is hit-tested against
 * where the cards really are, with a sticky margin, so nearing the edge of the wide open card does not
 * tip the deck over. A card's chart and words fade in as it reaches full width. Until someone touches
 * it or presses pause, the deck turns over every few seconds; once paused it stays paused until someone
 * presses play. Below 48rem the cards stack, all open, and nothing moves; with reduced motion the deck
 * snaps instead of gliding and never turns by itself, so it shows no pause button.
 */

// The card fills its box, so its outline sits just inside the edge, as the trade ladder's rows do.
const insetOutline =
  'focus-visible:outline-[3px] focus-visible:outline-offset-[-3px] focus-visible:outline-dashed focus-visible:outline-ring';

export function WinsDeck({ cards }: { cards: readonly WinsDeckCard[] }) {
  const {
    open,
    setPaused,
    still,
    turning,
    deckRef,
    choose,
    scrubChart,
    handlePointerLeave,
    handleArrowKey,
  } = useWinsDeckAnimation(cards);

  return (
    <>
      <ol
        ref={deckRef}
        className="mt-8 grid gap-3 md:flex md:h-[464px]"
        onPointerMove={(event) => {
          if (event.pointerType !== 'mouse') return;
          scrubChart(event.clientX);
        }}
        onFocus={() => setPaused(true)}
        onPointerLeave={handlePointerLeave}
      >
        {cards.map((card, index) => (
          <li
            key={card.tradeId}
            data-shown={index === 0 ? 'true' : 'false'}
            data-visible={index === 0 ? 'true' : 'false'}
            style={
              { '--shown': index === 0 ? 1 : 0, '--hidden': index === 0 ? 0 : 1 } as CSSProperties
            }
            className="group relative min-w-0 overflow-hidden border border-border/60 bg-card transition-colors hover:border-foreground/25 md:flex-[1_1_0]"
          >
            <button
              type="button"
              aria-expanded={open === index}
              aria-controls={`win-${card.tradeId}`}
              onClick={() => choose(index)}
              onKeyDown={handleArrowKey}
              className={`absolute inset-0 z-[2] hidden w-full cursor-pointer text-left group-data-[shown=true]:z-0 md:block ${insetOutline}`}
            >
              <span
                aria-hidden="true"
                className="absolute inset-x-0 top-6 text-center font-display text-3xl font-semibold leading-none text-muted-foreground opacity-[var(--hidden)] lg:text-5xl"
              >
                {String(index + 1).padStart(2, '0')}.
              </span>
              {/* The button is named by what it shows: the club, the year and its result. */}
              <span className="absolute inset-x-0 bottom-5 top-20 flex flex-col items-center justify-between gap-3 opacity-[var(--hidden)] lg:top-24">
                <span className="flex flex-col items-center gap-1.5">
                  <ClubBadge clubName={card.clubName} named />
                  <span className="font-display text-xs font-medium leading-none tabular-nums text-muted-foreground">
                    {card.year}
                  </span>
                </span>
                <span className="rotate-180 whitespace-nowrap font-display text-xl font-semibold leading-none [writing-mode:vertical-rl] lg:text-2xl">
                  {card.clubName}
                </span>
                <span className="font-display text-sm font-semibold tabular-nums text-primary lg:text-xl">
                  {card.net}
                </span>
              </span>
            </button>
            <div
              id={`win-${card.tradeId}`}
              className="relative z-[1] flex h-full flex-col md:absolute md:inset-y-0 md:left-0 md:w-full md:min-w-[var(--panel,404px)] md:translate-x-[calc((1_-_var(--shown))_*_-18px)] md:opacity-[var(--shown)] md:group-data-[shown=false]:pointer-events-none md:group-data-[visible=false]:invisible"
            >
              <canvas
                aria-hidden="true"
                data-illustration=""
                width={CHART_WIDTH * 2}
                height={CHART_HEIGHT * 2}
                onPointerDown={(event) => {
                  if (event.pointerType === 'mouse') return;
                  scrubChart(event.clientX);
                }}
                onPointerMove={(event) => {
                  if (event.pointerType === 'mouse' || event.buttons === 0) return;
                  scrubChart(event.clientX);
                }}
                className="block aspect-[404/200] w-full touch-pan-y bg-muted"
              />
              <div className="flex flex-1 flex-col gap-2.5 px-4 pb-3 pt-4 lg:px-5 xl:px-6">
                <span className="flex items-baseline justify-between gap-3 text-sm text-muted-foreground">
                  <span className="min-w-0">{card.heading}</span>
                  <span
                    aria-hidden="true"
                    className="shrink-0 font-display text-sm font-semibold tabular-nums"
                  >
                    {String(index + 1).padStart(2, '0')}.
                  </span>
                </span>
                <span className="flex items-baseline justify-between gap-2 font-display text-xl font-semibold leading-none lg:text-2xl xl:gap-3 xl:text-3xl">
                  <span className="flex min-w-0 items-center gap-2">
                    <ClubBadge clubName={card.clubName} named />
                    <b className="truncate font-semibold" title={card.clubName}>
                      {card.clubName}
                    </b>
                  </span>
                  <span className="shrink-0 tabular-nums text-primary">{card.net}</span>
                </span>
                <span className="sr-only">
                  Net PAV{' '}
                  {card.points
                    .map(({ reading, value }) => `${reading.toLowerCase()} ${value}`)
                    .join(', ')}
                  .
                </span>
                <dl className="m-0 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 text-sm">
                  {card.rows.map((row) => (
                    <div key={`${row.label}-${row.value}`} className="contents">
                      <dt
                        title={
                          row.other && card.otherDetail
                            ? `${row.label}: ${card.otherDetail}`
                            : undefined
                        }
                        className={row.other ? 'truncate text-muted-foreground' : 'truncate'}
                      >
                        {row.label}
                        {row.other && card.otherDetail ? <span> · {card.otherDetail}</span> : null}
                      </dt>
                      <dd
                        className={`m-0 text-right font-semibold tabular-nums ${row.other ? 'text-muted-foreground' : ''}`}
                      >
                        {row.value}
                      </dd>
                    </div>
                  ))}
                </dl>
                {/* Stacked on a phone every card is open, so each carries its own values. */}
                <WinsDeckValues card={card} className="md:hidden" />
                <div className="mt-auto flex items-center justify-between gap-3">
                  <Link
                    href={card.href}
                    className={`group/cta inline-flex min-h-11 items-center gap-2 text-sm font-semibold underline underline-offset-4 ${focusOutline}`}
                  >
                    Open the trade
                    <span className="sr-only">
                      {' '}
                      {card.year} {card.clubName}
                    </span>{' '}
                    <ArrowRight
                      className="size-4 transition-transform group-hover/cta:translate-x-1"
                      aria-hidden="true"
                    />
                  </Link>
                  {card.roundedSumDiffers ? (
                    <span className="text-xs tabular-nums text-muted-foreground">
                      Rounded to 0.1
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
          </li>
        ))}
      </ol>
      <WinsDeckControls
        cards={cards}
        open={open}
        still={still}
        turning={turning}
        onTogglePause={() => setPaused(turning)}
        onChoose={choose}
        onArrowKey={handleArrowKey}
      />
      {cards[open] ? (
        <WinsDeckValues
          card={cards[open]}
          className="mt-2 hidden max-w-sm md:block"
          // The table follows the open card, so opening it pauses the deck.
          onToggle={(event) => {
            if (event.currentTarget.open) setPaused(true);
          }}
        />
      ) : null}
    </>
  );
}
