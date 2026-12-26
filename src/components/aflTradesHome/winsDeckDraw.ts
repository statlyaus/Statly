import type { WinsDeckPoint } from './winsDeckModel';

/**
 * One deal drawn as fine lines (owner, 2026-12-02): they come in from the left in the other club's
 * colour, pinch at the trade, then run through each season as a ribbon whose half-height is the
 * winner's net PAV at that season's end. A season the winner was behind has no ribbon, so it hangs a
 * ring below the midline. The lines drift a little; near the pointer they part and a reading shows the
 * season under it.
 */

export const CHART_WIDTH = 404;
export const CHART_HEIGHT = 200;

const X0 = 44;
const X1 = CHART_WIDTH - 28;
/** The y the ribbon is drawn about: no height there is level. */
export const MIDLINE = 98;
/** The ribbon's half-height at the scale's top: the biggest net on the deck. */
export const HALF_MAX = 66;
const STRANDS = 38;

export interface WinsDeckPaint {
  readonly ground: string;
  readonly ink: string;
  readonly quiet: string;
  readonly font: string;
}

export interface WinsDeckPointer {
  /** Pointer x on the chart, eased; meaningful only while `strength` is above zero. */
  readonly x: number;
  /** 0 with no pointer on the chart, easing up to 1 while there is one. */
  readonly strength: number;
  /** The season the reading sits on, eased between seasons; null for no reading. */
  readonly season: number | null;
}

/** Where on the chart season index `k` of `n` sits. */
export const seasonX = (k: number, n: number) => X0 + (n > 1 ? (k * (X1 - X0)) / (n - 1) : 0);

/** The season index nearest a pointer x, pulled a little towards the middle of each season. */
export function seasonUnder(x: number, n: number): number {
  if (n <= 1) return 0;
  const want = Math.max(0, Math.min(n - 1, ((x - X0) / (X1 - X0)) * (n - 1)));
  return Math.round(want) + (want - Math.round(want)) * 0.6;
}

/** Season marks are 11px, the site's smallest text; "Trade" and a year need about this much room. */
const MARK_ROOM = 34;

/**
 * Which season marks to write: all of them while each has room, else every second (or third) one,
 * always keeping the trade and the latest season. The reading above the chart names any season.
 */
export function shownMarks(n: number, room = MARK_ROOM): boolean[] {
  const spacing = n > 1 ? (X1 - X0) / (n - 1) : Infinity;
  const every = Math.ceil(room / spacing);
  return Array.from(
    { length: n },
    (_, k) => k === n - 1 || (k % every === 0 && n - 1 - k >= every)
  );
}

/**
 * The ribbon's half-height at `x` for a net scale topping out at `top`. Before the trade the lines
 * come in at the scale's full height and ease down to meet the first point; after it, the height
 * follows the net between season ends and is nothing below zero.
 */
export function ribbonHalf(points: readonly WinsDeckPoint[], top: number, x: number): number {
  const n = points.length;
  const first = (Math.max(0, points[0]?.net ?? 0) / top) * HALF_MAX;
  if (x <= X0 || n < 2) {
    const t = Math.max(0, Math.min(1, x / X0));
    const e = t * t * (3 - 2 * t);
    return HALF_MAX * (1 - e) + first * e;
  }
  const f = Math.min(n - 1, ((Math.min(x, X1) - X0) / (X1 - X0)) * (n - 1));
  const k = Math.min(n - 2, Math.floor(f));
  const e = (1 - Math.cos((f - k) * Math.PI)) / 2;
  const value = (points[k]?.net ?? 0) * (1 - e) + (points[k + 1]?.net ?? 0) * e;
  return (Math.max(0, value) / top) * HALF_MAX;
}

/**
 * Where to mark each season the winner was behind: a hollow ring hung below the midline as far as the
 * ribbon would reach for that net, and at least 6 so a small deficit still shows.
 */
export function behindMarks(
  points: readonly WinsDeckPoint[],
  top: number
): { readonly x: number; readonly y: number }[] {
  return points.flatMap(({ net, standing }, k) =>
    standing === 'behind'
      ? [{ x: seasonX(k, points.length), y: MIDLINE + Math.max(6, (-net / top) * HALF_MAX) }]
      : []
  );
}

export function drawDeal(
  ctx: CanvasRenderingContext2D,
  points: readonly WinsDeckPoint[],
  colours: { readonly from: string; readonly to: string },
  /** The net at the ribbon's full height, shared by every card on the deck. */
  top: number,
  scale: number,
  clock: number,
  pointer: WinsDeckPointer,
  paint: WinsDeckPaint
): void {
  const n = points.length;
  const half = (x: number) => ribbonHalf(points, top, x);
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.fillStyle = paint.ground;
  ctx.fillRect(0, 0, CHART_WIDTH, CHART_HEIGHT);
  // Quiet centre axis from the trade to the final season, grounding the symmetric ribbon.
  ctx.save();
  ctx.globalAlpha = 0.14;
  ctx.strokeStyle = paint.quiet;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(X0, MIDLINE);
  ctx.lineTo(X1, MIDLINE);
  ctx.stroke();
  ctx.restore();
  const gradient = ctx.createLinearGradient(0, 0, X1, 0);
  gradient.addColorStop(0, `${colours.from}55`);
  gradient.addColorStop(X0 / X1, `${colours.to}80`);
  gradient.addColorStop(1, `${colours.to}e6`);
  ctx.strokeStyle = gradient;
  ctx.lineWidth = 0.75;
  for (let strand = 0; strand < STRANDS; strand++) {
    const u = (strand / (STRANDS - 1)) * 2 - 1;
    ctx.beginPath();
    for (let x = 0; x <= X1; x += 4) {
      const h = half(x);
      const dx = x - pointer.x;
      const near = Math.exp(-(dx * dx) / 4200) * pointer.strength;
      const drift =
        Math.sin(x * 0.028 + clock * 1.6 + u * 3.1) * (1.2 + 1.6 * near + (x < X0 ? 2 : 0));
      const y = MIDLINE + u * h * (1 + near * 0.12) + drift;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // The ribbon pinches to nothing below zero, so a season behind hangs a ring under the midline
  // instead of reading as level.
  ctx.save();
  ctx.strokeStyle = paint.ink;
  ctx.fillStyle = paint.ground;
  ctx.lineWidth = 1;
  for (const { x, y } of behindMarks(points, top)) {
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.moveTo(x, MIDLINE);
    ctx.lineTo(x, y - 3);
    ctx.stroke();
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
  const hasSeason = pointer.season !== null && n > 0;
  const activeIndex = hasSeason ? Math.max(0, Math.min(n - 1, Math.round(pointer.season!))) : -1;
  const isHovering = pointer.strength > 0.03;
  ctx.textAlign = 'center';
  // A phone draws the card narrower than its 404 units; the marks grow to stay 11 CSS pixels.
  const shrink = Math.min(1, scale / (globalThis.devicePixelRatio || 1));
  const shown = shownMarks(n, MARK_ROOM / shrink);
  points.forEach(({ mark }, k) => {
    const isActive = k === activeIndex;
    if (!shown[k]) return;
    ctx.font = `${isActive ? '600' : '500'} ${11 / shrink}px ${paint.font}`;
    ctx.fillStyle = isActive ? paint.ink : paint.quiet;
    ctx.globalAlpha = isActive && !isHovering ? 0.78 : 1;
    ctx.fillText(mark, seasonX(k, n), CHART_HEIGHT - 6);
  });
  ctx.globalAlpha = 1;
  if (!hasSeason || pointer.season === null) return;
  const x = X0 + (n > 1 ? (pointer.season * (X1 - X0)) / (n - 1) : 0);
  const h = half(x);
  const point = points[activeIndex];
  if (!point) return;
  // At rest (strength = 0) the latest season sits quietly anchored; on hover it reaches full contrast.
  const alpha = isHovering ? Math.min(1, 0.72 + pointer.strength * 0.28) : 0.72;
  // Subtle stem anchoring the floating reading pill to the active season column.
  if (MIDLINE - h - 6 > 26) {
    ctx.globalAlpha = alpha * 0.35;
    ctx.strokeStyle = paint.quiet;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, 26);
    ctx.lineTo(x, MIDLINE - h - 6);
    ctx.stroke();
  }
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = paint.quiet;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, MIDLINE - h - 6);
  ctx.lineTo(x, MIDLINE + h + 6);
  ctx.stroke();
  ctx.fillStyle = paint.ink;
  ctx.beginPath();
  ctx.arc(x, MIDLINE - h, 2.5, 0, Math.PI * 2);
  ctx.arc(x, MIDLINE + h, 2.5, 0, Math.PI * 2);
  ctx.fill();
  const text = `${point.reading}: ${point.value}${point.standing === 'early' ? '*' : ''}`;
  ctx.font = `600 12px ${paint.font}`;
  const width = ctx.measureText(text).width + 14;
  const left = Math.max(4, Math.min(CHART_WIDTH - width - 4, x - width / 2));
  ctx.fillRect(left, 6, width, 20);
  ctx.fillStyle = paint.ground;
  ctx.textAlign = 'left';
  ctx.fillText(text, left + 7, 20);
  ctx.globalAlpha = 1;
}
