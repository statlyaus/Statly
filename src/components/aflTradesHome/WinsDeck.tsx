'use client';

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Pause, Play } from 'lucide-react';

import {
  CHART_HEIGHT,
  CHART_WIDTH,
  drawDeal,
  seasonUnder,
  type WinsDeckPaint,
} from './winsDeckDraw';
import type { WinsDeckCard } from './winsDeckModel';
import { cardFades, deckLayout, hoverTarget, springTo } from './winsDeckMotion';
import { WinsDeckValues } from './WinsDeckValues';
import { ClubBadge } from '@/components/aflTradeStory/ClubBadge';
import { focusOutline } from '@/components/ui/controlStyles';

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

const GAP = 12;
const TURN_MS = 5200;
const CLICK_LOCK_MS = 900;

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

const watchMotion = (onChange: () => void) => {
  if (typeof window.matchMedia !== 'function') return () => {};
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};

const motionReduced = () =>
  typeof window.matchMedia === 'function' && window.matchMedia(REDUCED_MOTION).matches;

/** Size a chart's pixels to its CSS width, so its fine lines stay crisp; returns the scale. */
function sharpen(chart: HTMLCanvasElement, cssWidth?: number): number {
  const measured = cssWidth ?? chart.getBoundingClientRect().width;
  const width = Math.round(measured * (window.devicePixelRatio || 1));
  if (width > 0 && chart.width !== width) {
    chart.width = width;
    chart.height = Math.round((width * CHART_HEIGHT) / CHART_WIDTH);
  }
  return chart.width / CHART_WIDTH;
}

export function WinsDeck({ cards }: { cards: readonly WinsDeckCard[] }) {
  const [open, setOpen] = useState(0);
  const [paused, setPaused] = useState(false);
  const still = useSyncExternalStore(watchMotion, motionReduced, () => false);
  // The counter is silent while the deck turns by itself and announces each change someone makes.
  const turning = !paused && !still;
  const live = useRef({ open: 0, paused: false });
  live.current = { open, paused };
  const deck = useRef<HTMLOListElement>(null);
  const pointer = useRef({ x: 0, on: false });
  const lockUntil = useRef(0);
  const wakeRef = useRef<() => void>(() => {});

  useEffect(() => {
    wakeRef.current();
  }, [open]);

  useEffect(() => {
    const list = deck.current;
    // Without these (an old browser, a test page) the deck stays as it was first drawn: card one open.
    if (
      !list ||
      typeof window.matchMedia !== 'function' ||
      typeof IntersectionObserver !== 'function'
    )
      return;
    const still = window.matchMedia(REDUCED_MOTION);
    const wide = window.matchMedia('(min-width: 48rem)');
    const style = getComputedStyle(list);
    const paint: WinsDeckPaint = {
      ground: style.getPropertyValue('--muted').trim() || 'Canvas',
      ink: style.getPropertyValue('--foreground').trim() || 'CanvasText',
      quiet: style.getPropertyValue('--muted-foreground').trim() || 'GrayText',
      font: style.fontFamily,
    };
    const items = Array.from(list.children) as HTMLElement[];
    const canvases = items.map((item) => item.querySelector('canvas'));
    const contexts = canvases.map((chart) => chart?.getContext('2d') ?? null);
    const n = cards.length;
    let focus = 0.5 / n;
    let speed = 0;
    let hovered: number | null = null;
    let strength = 0;
    let chartX = 0;
    let season: number | null = null;
    let clock = 0;
    let last = 0;
    let frame = 0;
    let readingFor = -1;
    // Off screen, the deck does no work.
    let visible = true;

    const stopFrame = () => {
      if (frame) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
      last = 0;
    };

    const schedule = () => {
      if (!frame && visible && wide.matches) {
        frame = requestAnimationFrame(tick);
      }
    };

    // The open card's chart: the strands part under the pointer and the reading follows it.
    const drawCharts = (
      panelWidth: number,
      cardWidths: readonly number[],
      shownValues: number[],
      activeCanvasRect: DOMRect | null,
      dt: number,
      snap: boolean
    ) => {
      let local: number | null = null;
      if (pointer.current.on && activeCanvasRect && activeCanvasRect.width) {
        local =
          ((pointer.current.x - activeCanvasRect.left) * CHART_WIDTH) / activeCanvasRect.width;
      }
      const onChart = local !== null && local >= 0 && local <= CHART_WIDTH;
      const ease = (rate: number) => (snap ? 1 : 1 - Math.exp(-dt * rate));
      strength += ((onChart ? 1 : 0) - strength) * ease(8);
      if (local !== null) chartX += (local - chartX) * ease(20);
      clock += snap ? 0 : dt * (0.4 + strength * 0.6);
      items.forEach((_, j) => {
        const card = cards[j];
        const chart = canvases[j];
        const context = contexts[j];
        if (!card || !chart || !context || (shownValues[j] ?? 0) <= 0.01) return;
        const scale = sharpen(chart, Math.max(panelWidth, Math.floor(cardWidths[j] ?? panelWidth)));
        let reading: number | null = null;
        if (j === live.current.open) {
          if (readingFor !== j) {
            readingFor = j;
            season = null;
          }
          const restingSeason = Math.max(0, card.points.length - 1);
          const goal = onChart ? seasonUnder(chartX, card.points.length) : restingSeason;
          season = season === null ? goal : season + (goal - season) * ease(24);
          reading = season;
        } else if (card.points.length > 0) {
          reading = card.points.length - 1;
        }
        drawDeal(
          context,
          card.points,
          { from: card.fromColour, to: card.toColour },
          scale,
          clock,
          {
            x: j === live.current.open ? chartX : -999,
            strength: j === live.current.open ? strength : 0,
            season: reading,
          },
          paint
        );
      });
    };

    const tick = (now: number) => {
      frame = 0;
      if (!visible) return;
      if (!wide.matches) {
        items.forEach((item) => item.style.removeProperty('flex-grow'));
        return;
      }
      const dt = Math.min(0.05, last ? (now - last) / 1000 : 0);
      last = now;
      const snap = still.matches;

      // Batch all DOM layout reads before any style writes to avoid forced synchronous reflows.
      const listWidth = list.clientWidth;
      const spans = pointer.current.on ? items.map((item) => item.getBoundingClientRect()) : null;
      const activeCanvas = canvases[live.current.open];
      const activeCanvasRect =
        pointer.current.on && activeCanvas ? activeCanvas.getBoundingClientRect() : null;

      // Off the deck (or briefly after an explicit click), the focus heads for the chosen card.
      const hoverUnlocked = now >= lockUntil.current;
      let target = (live.current.open + 0.5) / n;
      if (spans && hoverUnlocked) {
        ({ hovered, target } = hoverTarget(spans, pointer.current.x, hovered, live.current.open));
      } else {
        hovered = null;
      }
      [focus, speed] = snap
        ? [target, 0]
        : springTo(focus, speed, target, dt, pointer.current.on ? 4.2 : 3);
      const layout = deckLayout(focus, n, listWidth - GAP * (n - 1));
      const panelWidth = Math.floor(layout.open);
      list.style.setProperty('--panel', `${panelWidth}px`);
      let biggest = 0;
      const shownValues: number[] = new Array(items.length);
      items.forEach((item, j) => {
        if ((layout.grow[j] ?? 1) > (layout.grow[biggest] ?? 1)) biggest = j;
        item.style.flexGrow = (layout.grow[j] ?? 1).toFixed(4);
        const { shown, face } = cardFades(layout.widths[j] ?? 0, layout.open);
        shownValues[j] = shown;
        item.style.setProperty('--shown', shown.toFixed(3));
        item.style.setProperty('--hidden', face.toFixed(3));
        item.dataset.shown = shown > 0.6 ? 'true' : 'false';
        // Hidden panels leave the tab order and the accessibility tree, not just the eye.
        item.dataset.visible = shown > 0.01 ? 'true' : 'false';
      });
      if (pointer.current.on && hoverUnlocked && biggest !== live.current.open) setOpen(biggest);
      drawCharts(panelWidth, layout.widths, shownValues, activeCanvasRect, dt, snap);

      // With reduced motion, snap once per state/pointer change instead of spinning at 60fps.
      if (!snap) {
        frame = requestAnimationFrame(tick);
      }
    };

    wakeRef.current = schedule;

    // Like a slideshow, the deck turns by itself only while people can see it, and coming back
    // gives the card they left a full turn before the next one opens.
    let turn = 0;
    const startTurning = () => {
      window.clearInterval(turn);
      turn = window.setInterval(() => {
        if (document.hidden || !visible) return;
        if (!live.current.paused && !still.matches && wide.matches)
          setOpen((value) => (value + 1) % n);
      }, TURN_MS);
    };
    const handleVisibility = () => {
      if (!document.hidden) startTurning();
    };

    const watch = new IntersectionObserver(([entry]) => {
      const wasVisible = visible;
      visible = entry?.isIntersecting ?? true;
      if (visible) {
        schedule();
        if (!wasVisible) startTurning();
      } else stopFrame();
    });
    watch.observe(list);

    // Stacked on a phone: draw every chart once, still.
    const drawStill = () => {
      if (wide.matches) {
        schedule();
        return;
      }
      stopFrame();
      items.forEach((item) => item.style.removeProperty('flex-grow'));
      canvases.forEach((chart, j) => {
        const card = cards[j];
        const context = contexts[j];
        if (!card || !chart || !context) return;
        const scale = sharpen(chart);
        drawDeal(
          context,
          card.points,
          { from: card.fromColour, to: card.toColour },
          scale,
          0,
          { x: -999, strength: 0, season: card.points.length > 0 ? card.points.length - 1 : null },
          paint
        );
      });
    };
    const handleMotionChange = () => {
      if (still.matches) {
        stopFrame();
        schedule();
      } else {
        schedule();
      }
    };
    drawStill();
    wide.addEventListener('change', drawStill);
    still.addEventListener('change', handleMotionChange);
    startTurning();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      wakeRef.current = () => {};
      stopFrame();
      window.clearInterval(turn);
      document.removeEventListener('visibilitychange', handleVisibility);
      watch.disconnect();
      wide.removeEventListener('change', drawStill);
      still.removeEventListener('change', handleMotionChange);
    };
  }, [cards]);

  const choose = (index: number) => {
    // A choice from the keyboard or a button wins over where the mouse happens to rest, and holds
    // briefly so moving the cursor toward "Open the trade" does not accidentally tip into a neighbor.
    pointer.current = { ...pointer.current, on: false };
    lockUntil.current = performance.now() + CLICK_LOCK_MS;
    setPaused(true);
    setOpen((index + cards.length) % cards.length);
  };

  const scrubChart = (clientX: number) => {
    pointer.current = { x: clientX, on: true };
    if (!paused) setPaused(true);
    wakeRef.current();
  };

  const handleArrowKey = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      choose(open - 1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      choose(open + 1);
    }
  };

  return (
    <>
      <ol
        ref={deck}
        className="mt-8 grid gap-3 md:flex md:h-[464px]"
        onPointerMove={(event) => {
          if (event.pointerType !== 'mouse') return;
          scrubChart(event.clientX);
        }}
        onFocus={() => setPaused(true)}
        onPointerLeave={() => {
          pointer.current = { ...pointer.current, on: false };
          wakeRef.current();
        }}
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
                className="absolute inset-x-0 top-6 text-center font-display text-3xl font-light leading-none text-muted-foreground opacity-[var(--hidden)] lg:text-5xl"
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
                    <b className="truncate font-semibold">{card.clubName}</b>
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
      <div className="mt-5 hidden items-center gap-4 md:flex">
        {still ? null : (
          <button
            type="button"
            aria-label={turning ? 'Pause the wins' : 'Play the wins'}
            onClick={() => setPaused(turning)}
            className={`inline-flex size-11 shrink-0 items-center justify-center rounded-cut border border-foreground hover:bg-foreground hover:text-background ${focusOutline}`}
          >
            {turning ? (
              <Pause className="size-5" aria-hidden="true" />
            ) : (
              <Play className="size-5" aria-hidden="true" />
            )}
          </button>
        )}
        <span
          className="min-w-16 font-display text-sm font-semibold tabular-nums"
          aria-live={turning ? 'off' : 'polite'}
        >
          {String(open + 1).padStart(2, '0')} / {String(cards.length).padStart(2, '0')}
        </span>
        <div className="flex flex-1 items-center gap-2" role="group" aria-label="Choose a win">
          {cards.map((card, index) => (
            <button
              key={card.tradeId}
              type="button"
              aria-label={`Show win ${index + 1}: ${card.year} ${card.clubName}`}
              aria-pressed={index === open}
              onClick={() => choose(index)}
              onKeyDown={handleArrowKey}
              className={`group/seg flex flex-1 cursor-pointer items-center py-2 ${focusOutline}`}
            >
              <span
                aria-hidden="true"
                className={`block w-full transition-colors ${
                  index === open
                    ? 'h-1 bg-primary'
                    : 'h-0.5 bg-border group-hover/seg:bg-muted-foreground'
                }`}
              />
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-label="Previous win"
          onClick={() => choose(open - 1)}
          className={`inline-flex size-11 items-center justify-center rounded-cut border border-foreground hover:bg-foreground hover:text-background ${focusOutline}`}
        >
          <ArrowLeft className="size-5" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Next win"
          onClick={() => choose(open + 1)}
          className={`inline-flex size-11 items-center justify-center rounded-cut border border-foreground hover:bg-foreground hover:text-background ${focusOutline}`}
        >
          <ArrowRight className="size-5" aria-hidden="true" />
        </button>
      </div>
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
