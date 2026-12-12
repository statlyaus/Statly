import { useId } from 'react';

import { DAWSON_SEASONS, DAWSON_TRADE } from './dawsonExample';
import { f2 } from './explainerFormat';

export const label = 'font-display text-[0.75rem] font-semibold text-muted-foreground';

export const lastOf = <T,>(items: readonly [T, ...T[]] | readonly T[]): T => {
  const item = items.at(-1);
  if (item === undefined) throw new Error('expected at least one item');
  return item;
};

export type SketchKind = 'moneyball' | 'gridiron' | 'oval' | 'trade';

export function IntroWhat() {
  const facts: [string, string][] = [
    ['First published', 'August 2017'],
    ['Built from', 'Public AFL stats'],
  ];
  const roots: [string, string, string, SketchKind, string][] = [
    [
      'Moneyball',
      '1982 · Bill James, baseball',
      '',
      'moneyball',
      'James put one rough number on what a player was worth.',
    ],
    ['2008', 'Pro-Football-Reference', 'NFL', 'gridiron', 'Value split by position'],
    ['2017', 'HPN', 'AFL', 'oval', 'Rebuilt for footy'],
    ['Today', 'Statly', 'AFL trades', 'trade', 'Used to judge trades'],
  ];
  return (
    <div className="grid gap-5">
      <div className="ground-cobalt grid grid-cols-[auto_1fr] items-center gap-6 px-6 py-4">
        <span className="font-display text-[3.5rem] font-extrabold leading-none tracking-[-0.04em]">
          PAV
        </span>
        <dl className="grid text-[0.8125rem]">
          {facts.map(([k, v]) => (
            <div
              key={k}
              className="flex justify-between gap-4 border-t border-border py-1 first:border-t-0"
            >
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="text-right font-semibold">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div className="grid gap-2">
        <span className={label}>Where the idea came from</span>
        <ol className="grid grid-cols-2 gap-2 md:grid-cols-5">
          {roots.map(([year, who, sport, kind, note], i) => {
            const first = i === 0;
            const last = i === roots.length - 1;
            const ground = first
              ? 'ground-tint col-span-2'
              : last
                ? 'ground-stone'
                : 'ground-white';
            return (
              <li
                key={year}
                className={`${ground} grid content-start gap-1 border-2 border-foreground p-3`}
              >
                <Sketch kind={kind} />
                <span
                  className={`font-display font-bold leading-none ${first ? 'text-[1.875rem] font-extrabold tracking-[-0.02em]' : 'text-[1.375rem]'}`}
                >
                  {year}
                </span>
                <span className="text-[0.875rem] font-semibold leading-tight">{who}</span>
                <span className="text-[0.75rem] leading-snug text-muted-foreground">
                  {sport ? `${sport} · ` : ''}
                  {note}
                </span>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

export const COBALT = 'var(--primary)';
export const INK = 'var(--foreground)';
export const PAPER = 'var(--card)';

/** Hand-drawn marker sketches: a 2.1px round cobalt line with a slight wobble. */
export function Sketch({ kind }: { kind: SketchKind }) {
  const id = `rough-${useId().replace(/:/gu, '')}`;
  const line = {
    stroke: COBALT,
    strokeWidth: 2.1,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  };
  const moneyball = kind === 'moneyball';
  return (
    <svg
      viewBox={moneyball ? '0 0 220 118' : '0 0 120 80'}
      className={`mb-1 w-full ${moneyball ? 'h-[120px]' : 'h-[72px]'}`}
      aria-hidden="true"
    >
      <defs>
        <filter id={id}>
          <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="2" seed="7" />
          <feDisplacementMap in="SourceGraphic" scale="2.2" />
        </filter>
      </defs>
      <g filter={`url(#${id})`}>
        {moneyball && (
          <>
            {/* Original archetypes, not anyone's likeness (owner, 2026-11-20): the GM in the empty
                stands and the analyst with the numbers. */}
            <path
              d="M4 8 Q110 -2 216 8 M4 16 Q110 6 216 16 M4 24 Q110 14 216 24"
              {...line}
              strokeWidth={1.1}
              strokeDasharray="4 4"
            />
            <path d="M0 50 Q110 30 220 50" {...line} strokeWidth={1.4} />
            <path
              d="M50 66 Q72 56 94 66 L100 96 L44 96 Z"
              fill={INK}
              stroke={INK}
              strokeWidth={2.1}
              strokeLinejoin="round"
            />
            <path
              d="M64 61 L72 69 L80 61"
              stroke={PAPER}
              strokeWidth={1.4}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
            <path
              d="M47 72 L46 88"
              stroke={PAPER}
              strokeWidth={1.1}
              strokeLinecap="round"
              fill="none"
            />
            <path d="M72 54 V62" stroke={INK} strokeWidth={6} strokeLinecap="round" fill="none" />
            <circle cx="73" cy="45" r="11" fill={PAPER} stroke={INK} strokeWidth={2.1} />
            <path
              d="M61 46 Q60 31 74 32 Q87 32 85 44 Q80 37 72 38 Q65 39 64 50 Z"
              fill={INK}
              stroke={INK}
              strokeWidth={1.4}
              strokeLinejoin="round"
            />
            <path
              d="M84 45 L87 49 L84 50"
              stroke={INK}
              strokeWidth={1.4}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
            <path d="M79 44 h2" stroke={INK} strokeWidth={1.8} strokeLinecap="round" />
            <path
              d="M136 64 Q154 57 172 64 L176 104 L132 104 Z"
              fill={PAPER}
              stroke={COBALT}
              strokeWidth={2.1}
              strokeLinejoin="round"
            />
            <path d="M147 60 L154 66 L161 60" {...line} strokeWidth={1.6} />
            <path
              d="M154 66 L151 72 L154 86 L157 72 Z"
              fill={COBALT}
              stroke={COBALT}
              strokeWidth={1.2}
              strokeLinejoin="round"
            />
            <path d="M154 52 V59" {...line} strokeWidth={5} />
            <circle cx="154" cy="42" r="11" fill={PAPER} stroke={COBALT} strokeWidth={2.1} />
            <path
              d="M143 41 Q144 29 154 30 Q165 30 165 41 Q160 35 154 35 Q147 35 143 41 Z"
              fill={COBALT}
              stroke={COBALT}
              strokeWidth={1.2}
              strokeLinejoin="round"
            />
            <circle cx="149" cy="44" r="3.6" fill={PAPER} stroke={COBALT} strokeWidth={1.5} />
            <circle cx="159" cy="44" r="3.6" fill={PAPER} stroke={COBALT} strokeWidth={1.5} />
            <path d="M152.6 44 H155.4" {...line} strokeWidth={1.2} />
            <path d="M150 50 Q154 52 158 50" {...line} strokeWidth={1.3} />
            <path
              d="M160 76 L196 69 L199 90 L163 95 Z"
              fill={PAPER}
              stroke={INK}
              strokeWidth={2.1}
              strokeLinejoin="round"
            />
            <path
              d="M170 88 V82 M177 87 V77 M184 86 V79 M191 84 V73"
              stroke={INK}
              strokeWidth={2.6}
              strokeLinecap="round"
              fill="none"
            />
            <path
              d="M163 95 L199 90 L203 94 L165 100 Z"
              fill={INK}
              stroke={INK}
              strokeWidth={1.4}
              strokeLinejoin="round"
            />
            <path
              d="M140 70 Q150 86 164 92"
              fill="none"
              stroke={COBALT}
              strokeWidth={5}
              strokeLinecap="round"
            />
            {/* Front row of empty seats */}
            <path
              d="M2 100 h24 v14 h-24 Z M30 100 h24 v14 h-24 Z M58 100 h24 v14 h-24 Z M86 100 h24 v14 h-24 Z M114 104 h24 v10 h-24 Z M178 104 h24 v10 h-24 Z"
              fill={PAPER}
              stroke={COBALT}
              strokeWidth={1.8}
              strokeLinejoin="round"
            />
            <path d="M44 96 H100" stroke={INK} strokeWidth={6} strokeLinecap="round" />
          </>
        )}
        {kind === 'gridiron' && (
          <>
            <rect x="10" y="16" width="100" height="52" {...line} />
            <path d="M30 16 V68 M50 16 V68 M70 16 V68 M90 16 V68" {...line} strokeWidth={1.4} />
            <path d="M104 42 H114 M114 30 V54 M114 30 L118 22 M114 54 L118 62" {...line} />
            <ellipse
              cx="52"
              cy="42"
              rx="10"
              ry="6"
              transform="rotate(-25 52 42)"
              fill={COBALT}
              stroke={COBALT}
            />
            <path d="M48 42 L56 40" stroke={PAPER} strokeWidth={1.4} strokeLinecap="round" />
          </>
        )}
        {kind === 'oval' && (
          <>
            <ellipse cx="60" cy="42" rx="50" ry="30" {...line} />
            <rect x="50" y="32" width="20" height="20" {...line} strokeWidth={1.6} />
            <circle cx="60" cy="42" r="3" {...line} />
            <path d="M10 34 V50 M13 30 V54 M107 30 V54 M110 34 V50" {...line} />
            <ellipse
              cx="86"
              cy="20"
              rx="7"
              ry="4.5"
              transform="rotate(-30 86 20)"
              fill={COBALT}
              stroke={COBALT}
            />
          </>
        )}
        {kind === 'trade' && (
          <>
            <path d="M16 28 H92 M84 20 L94 28 L84 36" {...line} stroke={INK} />
            <path d="M104 52 H28 M36 44 L26 52 L36 60" {...line} stroke={INK} />
            <path
              d="M14 74 L38 66 L60 70 L84 60 L106 62"
              {...line}
              stroke={INK}
              strokeWidth={1.6}
            />
          </>
        )}
      </g>
    </svg>
  );
}

export function IntroWhy() {
  const points: [string, string][] = [
    [
      'Checked against the experts',
      "HPN compared it with Brownlow votes, All-Australian teams, best and fairests and Champion Data's ratings. It largely agreed.",
    ],
  ];
  return (
    <div className="grid gap-3">
      {points.map(([head, body]) => (
        <div key={head} className="grid gap-1 border-2 border-foreground bg-card p-4">
          <span className="font-display text-[1.125rem] font-bold">{head}</span>
          <span className="text-[0.9375rem] leading-relaxed">{body}</span>
        </div>
      ))}
    </div>
  );
}

export function ListPanel({
  head,
  items,
  ground,
}: {
  head: string;
  items: readonly string[];
  ground: string;
}) {
  return (
    <div className={`${ground} grid content-start gap-3 p-5`}>
      <span className="font-display text-[1.125rem] font-bold">{head}</span>
      <ul className="grid gap-2 text-[0.9375rem] leading-snug">
        {items.map((t) => (
          <li key={t} className="border-t border-foreground/15 pt-2">
            {t}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function IntroUse() {
  return (
    <ListPanel
      head="What it does well"
      ground="ground-tint"
      items={[
        'Works the same for every position and season',
        'Public stats and a published formula, so anyone can check our numbers',
        'Adds up every game of a season',
      ]}
    />
  );
}

/* ---------- Meet Dawson ---------- */

/** PAV bars with a title; screen readers hear a list, "2022: 20.94 PAV", in place of the drawing. */
export function Bars({
  title,
  bars,
}: {
  title: string;
  bars: readonly { key: string; value: number; label: string }[];
}) {
  const max = Math.max(...bars.map((x) => x.value)) * 1.15;
  const titleId = useId();
  // Each label sits above or below its bar, never on it, so it reads on the white panel.
  return (
    <figure aria-labelledby={titleId} className="grid gap-2">
      <figcaption id={titleId} className={label}>
        {title}
      </figcaption>
      <div className="flex h-52 items-stretch gap-3" aria-hidden="true">
        {bars.map((x) => (
          <div key={x.key} className="flex flex-1 flex-col items-center justify-end gap-1">
            <span className="text-[0.8125rem] font-semibold">{x.label}</span>
            <span
              className="w-full bg-primary"
              style={{ height: `calc((100% - 3rem) * ${x.value / max})` }}
            />
            <em className="text-[0.75rem] not-italic text-muted-foreground">{x.key}</em>
          </div>
        ))}
      </div>
      <ul className="sr-only">
        {bars.map((x) => (
          <li key={x.key}>
            {x.key}: {x.label} PAV
          </li>
        ))}
      </ul>
    </figure>
  );
}

export const SEASON_BARS_TITLE = 'His PAV for Adelaide, each season';

export const seasonBars = DAWSON_SEASONS.map((x) => ({
  key: String(x.season),
  value: Math.round(x.dawson.total * 100) / 100,
  label: f2(x.dawson.total),
}));

export function Meet() {
  return (
    <div className="grid gap-5">
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 border-2 border-foreground p-4">
        <div className="grid gap-1">
          <span className="text-[0.8125rem] text-muted-foreground">From</span>
          <span className="font-display text-[1.375rem] font-bold">{DAWSON_TRADE.from}</span>
        </div>
        <span className="font-display text-[1.75rem]" aria-hidden="true">
          →
        </span>
        <div className="grid gap-1 text-right">
          <span className="text-[0.8125rem] text-muted-foreground">To</span>
          <span className="font-display text-[1.375rem] font-bold">{DAWSON_TRADE.to}</span>
        </div>
        <p className="col-span-3 border-t border-muted pt-2 text-[0.875rem]">
          Jordan Dawson, {DAWSON_TRADE.tradeYear} trade period. Adelaide gave{' '}
          {DAWSON_TRADE.pickLabel}.
        </p>
      </div>
      <Bars title={SEASON_BARS_TITLE} bars={seasonBars} />
    </div>
  );
}

/* ---------- The pot ---------- */
