/**
 * The deal deck's motion, kept apart from the DOM so it can be tested (owner, 2026-12-02: "it needs
 * to feel like a dock on a mac"). Positions are in resting card units: 0 to 1 across the deck, card j
 * centred at (j + 0.5) / n.
 */

/** How much more room the card under the focus gets than a card far from it. */
export const GROW = 3.6;

interface Span {
  readonly left: number;
  readonly right: number;
  readonly width: number;
}

/**
 * Where the focus wants to be while the pointer is on the deck: the card under it, sticky by 28px so
 * the edge of a wide open card does not tip the deck over, leaning a little towards the pointer's side.
 */
export function hoverTarget(
  spans: readonly Span[],
  x: number,
  hovered: number | null,
  open: number
): { readonly hovered: number | null; readonly target: number } {
  const n = spans.length;
  let next = hovered;
  const current = hovered === null ? undefined : spans[hovered];
  if (!current || x < current.left - 28 || x > current.right + 28) {
    const hit = spans.findIndex((span) => x >= span.left + 6 && x <= span.right - 6);
    if (hit >= 0) next = hit;
  }
  const at = next ?? open;
  const span = spans[at];
  const lean = span?.width
    ? Math.max(-0.5, Math.min(0.5, (x - span.left - span.width / 2) / span.width)) * 0.3
    : 0;
  return { hovered: next, target: (at + 0.5 + lean) / n };
}

/** One step of a critically damped spring: it speeds up and slows down, never overshooting. */
export function springTo(
  focus: number,
  speed: number,
  target: number,
  dt: number,
  omega: number
): readonly [number, number] {
  const steps = Math.max(1, Math.ceil(dt / 0.008));
  let position = focus;
  let velocity = speed;
  for (let step = 0; step < steps; step++) {
    velocity += (-2 * omega * velocity - omega * omega * (position - target)) * (dt / steps);
    position += velocity * (dt / steps);
  }
  return [position, velocity];
}

const growth = (distance: number, n: number) => {
  const sigma = 0.78 / n;
  return 1 + GROW * Math.exp(-(distance * distance) / (sigma * sigma));
};

/**
 * Each card's share of the deck for a focus, and the width a card reaches when the focus rests on a
 * middle card (the open panel's width, so its words are never cut off on a narrower screen).
 */
export function deckLayout(
  focus: number,
  n: number,
  room: number
): { readonly grow: readonly number[]; readonly widths: readonly number[]; readonly open: number } {
  const grow = Array.from({ length: n }, (_, j) => growth(focus - (j + 0.5) / n, n));
  const total = grow.reduce((sum, value) => sum + value, 0);
  const middle = Math.floor(n / 2);
  const rest = Array.from({ length: n }, (_, j) => growth((j - middle) / n, n));
  const open = (room * (rest[middle] ?? 1)) / rest.reduce((sum, value) => sum + value, 0);
  return { grow, widths: grow.map((value) => (room * value) / total), open };
}

/** How far a card's open panel shows (0 to 1) and how far its closed face shows, from its width. */
export function cardFades(
  width: number,
  open: number
): { readonly shown: number; readonly face: number } {
  const t = Math.max(0, Math.min(1, (width - open * 0.9) / (open * 0.1)));
  return {
    shown: t * t * (3 - 2 * t),
    face: Math.max(0, Math.min(1, (open * 0.8 - width) / (open * 0.3))),
  };
}
