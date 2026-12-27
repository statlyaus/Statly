'use client';

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
  type RefObject,
} from 'react';

import {
  CHART_HEIGHT,
  CHART_WIDTH,
  drawDeal,
  seasonUnder,
  type WinsDeckPaint,
} from './winsDeckDraw';
import type { WinsDeckCard } from './winsDeckModel';
import { cardFades, deckLayout, hoverTarget, springTo } from './winsDeckMotion';

const GAP = 12;
const TURN_MS = 5200;
const CLICK_LOCK_MS = 900;
/** Close enough to count as arrived: well under a pixel, so the last step cannot be seen. */
const ARRIVED = 0.0001;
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

export interface WinsDeckAnimationState {
  open: number;
  paused: boolean;
  setPaused: (paused: boolean) => void;
  still: boolean;
  turning: boolean;
  deckRef: RefObject<HTMLOListElement | null>;
  choose: (index: number) => void;
  scrubChart: (clientX: number) => void;
  handlePointerLeave: () => void;
  handleArrowKey: (event: KeyboardEvent) => void;
}

export function useWinsDeckAnimation(cards: readonly WinsDeckCard[]): WinsDeckAnimationState {
  const [open, setOpen] = useState(0);
  const [paused, setPaused] = useState(false);
  const still = useSyncExternalStore(watchMotion, motionReduced, () => false);
  // The counter is silent while the deck turns by itself and announces each change someone makes.
  const turning = !paused && !still;
  const live = useRef({ open: 0, paused: false });
  live.current = { open, paused };
  const deckRef = useRef<HTMLOListElement>(null);
  const pointer = useRef({ x: 0, on: false });
  const lockUntil = useRef(0);
  const wakeRef = useRef<() => void>(() => {});

  useEffect(() => {
    wakeRef.current();
  }, [open, paused]);

  useEffect(() => {
    const list = deckRef.current;
    // Without these (an old browser, a test page) the deck stays as it was first drawn: card one open.
    if (
      !list ||
      typeof window.matchMedia !== 'function' ||
      typeof IntersectionObserver !== 'function'
    )
      return;
    const stillMedia = window.matchMedia(REDUCED_MOTION);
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
    };

    const schedule = () => {
      if (!frame && visible && wide.matches) {
        // The deck has been standing still, so its first step back must not cover that time.
        last = 0;
        frame = requestAnimationFrame(tick);
      }
    };

    // The open card's chart: the strands part under the pointer and the reading follows it.
    // Returns whether anything on it is still easing.
    const drawCharts = (
      panelWidth: number,
      cardWidths: readonly number[],
      shownValues: number[],
      activeCanvasRect: DOMRect | null,
      dt: number,
      snap: boolean,
      held: boolean
    ): boolean => {
      let local: number | null = null;
      if (pointer.current.on && activeCanvasRect && activeCanvasRect.width) {
        local =
          ((pointer.current.x - activeCanvasRect.left) * CHART_WIDTH) / activeCanvasRect.width;
      }
      const onChart = local !== null && local >= 0 && local <= CHART_WIDTH;
      const ease = (from: number, to: number, rate: number) => {
        const next = snap ? to : from + (to - from) * (1 - Math.exp(-dt * rate));
        return Math.abs(to - next) < ARRIVED ? to : next;
      };
      strength = ease(strength, onChart ? 1 : 0, 8);
      if (local !== null) chartX = ease(chartX, local, 20);
      if (!snap && !held) clock += dt * (0.4 + strength * 0.6);
      let easing = strength > 0;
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
          season = season === null ? goal : ease(season, goal, 24);
          reading = season;
          if (season !== goal) easing = true;
        } else if (card.points.length > 0) {
          reading = card.points.length - 1;
        }
        drawDeal(
          context,
          card.points,
          { from: card.fromColour, to: card.toColour },
          card.scaleTop,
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
      return easing;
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
      const snap = stillMedia.matches;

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
      const arrived = Math.abs(target - focus) < ARRIVED && Math.abs(speed) < ARRIVED;
      if (arrived) [focus, speed] = [target, 0];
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
      // Paused with the pointer off the deck, nothing may keep moving, the drifting lines included.
      const held = live.current.paused && !pointer.current.on;
      const easing = drawCharts(
        panelWidth,
        layout.widths,
        shownValues,
        activeCanvasRect,
        dt,
        snap,
        held
      );

      // With reduced motion, snap once per state/pointer change instead of spinning at 60fps. A held
      // deck stops once it settles; `schedule` wakes either one.
      if (!snap && !(held && arrived && !easing)) {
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
        if (!live.current.paused && !stillMedia.matches && wide.matches)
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

    // A deck at rest measures itself again only when its width changes.
    const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(schedule) : null;
    resize?.observe(list);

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
          card.scaleTop,
          scale,
          0,
          { x: -999, strength: 0, season: card.points.length > 0 ? card.points.length - 1 : null },
          paint
        );
      });
    };
    const handleMotionChange = () => {
      if (stillMedia.matches) {
        stopFrame();
        schedule();
      } else {
        schedule();
      }
    };
    drawStill();
    wide.addEventListener('change', drawStill);
    stillMedia.addEventListener('change', handleMotionChange);
    startTurning();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      wakeRef.current = () => {};
      stopFrame();
      window.clearInterval(turn);
      document.removeEventListener('visibilitychange', handleVisibility);
      watch.disconnect();
      resize?.disconnect();
      wide.removeEventListener('change', drawStill);
      stillMedia.removeEventListener('change', handleMotionChange);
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

  const handlePointerLeave = () => {
    pointer.current = { ...pointer.current, on: false };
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

  return {
    open,
    paused,
    setPaused,
    still,
    turning,
    deckRef,
    choose,
    scrubChart,
    handlePointerLeave,
    handleArrowKey,
  };
}
