'use client';

import { useCallback, useEffect, useRef } from 'react';

import { ease, marginAt, marginInk, marginText, railTop, whoText } from './marginMotion';
import { TOO_EARLY } from './tradePageModel';
import type { TreeMargin, TreeMarginPoint } from './tradeTreeModel';
import { canAnimate, type RailColours } from './tradeTreeRailMotion';

/** The phone strip's width in its units; on a wider screen the strip takes the tree's own width. */
export const PHONE_STRIP_W = 343;
/** The strip's line: under the checkpoint, the club ahead and the margin, stacked as on the rail. */
const STRIP_Y = 100;
/** The phone strip sits 16 units in from the card's edge; the wide strip runs flush with the tree. */
const STRIP_L = 16;

/** The line along the strip, dipping under the knob so the knob sits clear of it. */
function stripPath(cx: number, width: number, inset: number) {
  const cy = STRIP_Y - 8;
  const g = 11 + 5;
  const reach = g + 14;
  const low = cy + g + 6;
  return `M${inset},${STRIP_Y} L${cx - reach},${STRIP_Y} C${cx - reach + 8},${STRIP_Y} ${cx - g},${low} ${cx},${low} C${cx + g},${low} ${cx + reach - 8},${STRIP_Y} ${cx + reach},${STRIP_Y} L${width - inset},${STRIP_Y}`;
}

/**
 * The margin on phones, where the tree is a list: the same rail lying on its side above the list,
 * the upper club's side to the left. It plays once when it comes into view.
 */
export function TradeTreeMarginStrip({
  margin,
  colours,
  width = PHONE_STRIP_W,
}: {
  margin: TreeMargin;
  colours: RailColours;
  /** The tree's width in its units, so the strip runs the tree's full length at its text size. */
  width?: number;
}) {
  const holder = useRef<SVGSVGElement>(null);
  const line = useRef<SVGPathElement>(null);
  const knob = useRef<SVGCircleElement>(null);
  const dot = useRef<SVGCircleElement>(null);
  const who = useRef<SVGTextElement>(null);
  const big = useRef<SVGTextElement>(null);
  const when = useRef<SVGTextElement>(null);
  const ticks = useRef<(SVGGElement | null)[]>([]);

  const values = margin.points.map(({ value }) => value);
  const last = margin.points.at(-1)!;
  const top = railTop(margin.points);
  const mid = width / 2;
  const inset = width === PHONE_STRIP_W ? STRIP_L : 0;
  const x = useCallback(
    (value: number) => mid - (Math.max(-top, Math.min(top, value)) / top) * (mid - 40),
    [mid, top]
  );
  const scale = [top, top / 2, 0, -top / 2, -top];
  // Room for "End of 2026", "Too early to call" or the longer club name (Geist 700 is about 0.58em a letter), either
  // side of the labels' centre.
  const room = Math.max(
    70,
    (Math.max(margin.upper.length, margin.lower.length, TOO_EARLY.length) * 15 * 0.58) / 2 +
      inset +
      4
  );
  const labelX = (cx: number) => Math.max(room, Math.min(width - room, cx));
  const tickHidden = (tick: number, cx: number) => Math.abs(x(tick) - cx) < 26;

  const draw = useCallback(
    (value: number, point: TreeMarginPoint) => {
      const cx = x(value);
      const colour = marginInk(value, point, colours);
      line.current?.setAttribute('d', stripPath(cx, width, inset));
      knob.current?.setAttribute('cx', String(cx));
      dot.current?.setAttribute('cx', String(cx));
      dot.current?.setAttribute('fill', colour);
      if (who.current) {
        who.current.setAttribute('x', String(labelX(cx)));
        who.current.setAttribute('fill', colour);
        who.current.textContent = whoText(value, point, margin);
      }
      if (big.current) {
        big.current.setAttribute('x', String(labelX(cx)));
        big.current.setAttribute('fill', colour);
        big.current.textContent = marginText(value, point.pendingCount);
      }
      if (when.current) {
        when.current.setAttribute('x', String(labelX(cx)));
        when.current.textContent = point.label;
      }
      ticks.current.forEach((tick, at) => {
        if (tick) tick.style.opacity = tickHidden(scale[at]!, cx) ? '0' : '1';
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [x, colours, margin.upper, margin.lower, top]
  );

  useEffect(() => {
    const strip = holder.current;
    if (!strip || strip.getBoundingClientRect().width === 0) return;
    if (!canAnimate('(min-width: 0px)')) return;
    const box = strip.getBoundingClientRect();
    if (box.top < window.innerHeight && box.bottom > 0) return;
    draw(values[0] ?? 0, margin.points[0]!);
    let frame = 0;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some(({ isIntersecting }) => isIntersecting)) return;
        observer.disconnect();
        let started: number | null = null;
        const tick = (now: number) => {
          started ??= now;
          const q = Math.min(1, (now - started) / 3000);
          const at = ease(q) * (values.length - 1);
          draw(q < 1 ? marginAt(values, at) : last.value, margin.points[Math.round(at)]!);
          if (q < 1) frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      },
      { threshold: 0.6 }
    );
    observer.observe(strip);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cx = x(last.value);
  const colour = marginInk(last.value, last, colours);
  // The checkpoint, then the club ahead, then the margin, as the rail stacks them; the clubs' names
  // also sit at the strip's two ends (owner, 2026-11-28).
  const stripWhen = last.label;
  return (
    <svg
      ref={holder}
      className={width === PHONE_STRIP_W ? 'tt-strip tt-strip-phone' : 'tt-strip tt-strip-wide'}
      aria-hidden="true"
      viewBox={`0 0 ${width} 168`}
    >
      {scale.map((tick, at) => (
        <g
          key={tick}
          ref={(node) => {
            ticks.current[at] = node;
          }}
          style={{ opacity: tickHidden(tick, cx) ? 0 : 1, transition: 'opacity 0.15s' }}
        >
          <line
            x1={x(tick)}
            x2={x(tick)}
            y1={STRIP_Y + 6}
            y2={STRIP_Y + (tick === 0 ? 16 : 11)}
            stroke="var(--border)"
            strokeWidth="1.5"
          />
          <text
            data-tick=""
            x={x(tick)}
            y={STRIP_Y + 30}
            textAnchor="middle"
            fontSize="15"
            fill="var(--muted-foreground)"
          >
            {/* The two ends carry the unit; the knob only ever hides one of them. */}
            {tick === 0 ? '0' : Math.abs(tick) === top ? `${top} PAV` : Math.abs(tick)}
          </text>
        </g>
      ))}
      <text x={inset} y="162" fontSize="15" fontWeight="700" fill={colours.upper}>
        {margin.upper}
      </text>
      <text
        x={width - inset}
        y="162"
        textAnchor="end"
        fontSize="15"
        fontWeight="700"
        fill={colours.lower}
      >
        {margin.lower}
      </text>
      <path
        ref={line}
        d={stripPath(cx, width, inset)}
        fill="none"
        stroke="var(--foreground)"
        strokeWidth="2"
      />
      <circle
        ref={knob}
        cx={cx}
        cy={STRIP_Y - 8}
        r="11"
        fill="var(--warning)"
        stroke="var(--foreground)"
        strokeWidth="2"
      />
      <circle ref={dot} cx={cx} cy={STRIP_Y - 8} r="3.5" fill={colour} />
      <text
        ref={who}
        className="tt-strip-who"
        x={labelX(cx)}
        y="36"
        textAnchor="middle"
        fontSize="15"
        fontWeight="700"
        fill={colour}
      >
        {whoText(last.value, last, margin)}
      </text>
      <text
        ref={big}
        x={labelX(cx)}
        y="60"
        textAnchor="middle"
        fontSize="22"
        fontWeight="900"
        fill={colour}
        className="tt-svg-num"
      >
        {marginText(last.value, last.pendingCount)}
      </text>
      <text
        ref={when}
        x={labelX(cx)}
        y="15"
        textAnchor="middle"
        fontSize="15"
        fill="var(--muted-foreground)"
      >
        {stripWhen}
      </text>
    </svg>
  );
}
