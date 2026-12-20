'use client';

import { useEffect, useId, useState, type PointerEvent } from 'react';

import type { MarkKind } from './TradeTree';
import { BID_BASIS } from './tradeTreeText';

/**
 * The trade tree's key (owner, 2026-11-28): a row of icon buttons, each named in a word or two under
 * its icon (UI audit, 2026-12-03: bare icons left you guessing). Pointing at one with a mouse, or
 * focusing it, shows what it means in full and lights up its marks in the chart; a click or tap pins
 * it, a second click or Escape clears it. The chart's highlighter is drawn by the server and shown by the
 * stylesheet from this row's `data-active`, so the chart itself stays a server component.
 *
 * The chart is hidden from screen readers (the tree's text list stands in for it), so a highlight
 * means nothing to them: each button is read by its name with its meaning, with no pressed state,
 * and the line under the row, which repeats the meaning or says what lane thickness shows, is hidden
 * from them too.
 */

const ORDER: readonly MarkKind[] = [
  'received',
  'other',
  'away',
  'pick',
  'traded',
  'academy',
  'father_son',
  'next_generation_academy',
];

/** What a bid ring's share is (owner, 2026-12-21: percentage of the player, why it was a bid). */
const bidSays = (player: string) =>
  `A pick spent matching a bid for ${player}. It is worth its share of him, by the draft points it covered.`;

/**
 * One plain sentence per mark, saying what it means rather than how it looks (the icon shows that):
 * no bold run-in (owner, 2026-11-28). Every sentence holds for all three drawings, including the
 * tablet and preview charts, which leave the "traded to" notes out.
 */
const MEANING: Record<MarkKind, { readonly name: string; readonly says: string }> = {
  received: {
    name: 'Receiving club',
    says: 'Held by the club that received it in this trade, so its PAV counts for that side.',
  },
  other: {
    name: 'Other club',
    says: 'Held by the other club in the trade.',
  },
  away: {
    name: 'Left both clubs',
    says: 'It left both clubs in the trade for another club, so its PAV counts for neither side.',
  },
  pick: {
    name: 'Still a pick',
    says: 'Not yet used in a draft. A draft dot marks where it became a player.',
  },
  traded: {
    name: 'Traded on',
    says: 'Where a pick or player was traded on to another club.',
  },
  academy: { name: 'Academy bid', says: bidSays('an academy player') },
  father_son: { name: 'Father-son bid', says: bidSays('a father-son player') },
  next_generation_academy: {
    name: 'Next Gen bid',
    says: bidSays('a Next Generation Academy player'),
  },
};

/** Shown while no icon is in use: the one reading the icons do not cover. */
const AT_REST = 'A thicker lane means more PAV.';

function KeyIcon({ kind, hatch }: { kind: MarkKind; hatch: string }) {
  if (kind === 'academy' || kind === 'father_son' || kind === 'next_generation_academy') {
    const mark = BID_BASIS[kind].mark;
    return (
      <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24">
        <circle
          cx="12"
          cy="12"
          r="10.75"
          fill="var(--card)"
          stroke="var(--foreground)"
          strokeWidth="1.5"
        />
        <text
          x="12"
          y="16"
          textAnchor="middle"
          fontSize="11"
          fontWeight="700"
          fill="var(--foreground)"
        >
          {mark}
        </text>
      </svg>
    );
  }
  if (kind === 'traded')
    return (
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20">
        <circle
          cx="10"
          cy="10"
          r="8.5"
          fill="var(--card)"
          stroke="var(--foreground)"
          strokeWidth="1.5"
        />
        <text
          x="10"
          y="14"
          textAnchor="middle"
          fontSize="11"
          fontWeight="700"
          fill="var(--foreground)"
        >
          ⇄
        </text>
      </svg>
    );
  return (
    <svg aria-hidden="true" width="26" height="10" viewBox="0 0 26 10">
      {kind === 'away' ? (
        <defs>
          <pattern
            id={hatch}
            width="5"
            height="5"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="5" height="5" fill="var(--card)" />
            <line x1="0" y1="0" x2="0" y2="5" stroke="var(--foreground)" strokeWidth="2" />
          </pattern>
        </defs>
      ) : null}
      {kind === 'pick' ? (
        <rect
          x="0.6"
          y="2.6"
          width="24.8"
          height="4.8"
          fill="var(--card)"
          stroke="var(--foreground)"
          strokeWidth="1.2"
        />
      ) : (
        <rect
          x="0.5"
          y="0.5"
          width="25"
          height="9"
          fill={
            kind === 'received'
              ? 'var(--foreground)'
              : kind === 'other'
                ? 'var(--border)'
                : `url(#${hatch})`
          }
          // The chart's edges: none on a receiving bar, ink round an other-club or hatched one.
          stroke={kind === 'received' ? 'none' : 'var(--foreground)'}
          strokeWidth="1"
        />
      )}
    </svg>
  );
}

export function TradeTreeKey({ kinds }: { kinds: readonly MarkKind[] }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/gu, '');
  const shown = ORDER.filter((kind) => kinds.includes(kind));
  const [pinned, setPinned] = useState<MarkKind | null>(null);
  const [preview, setPreview] = useState<MarkKind | null>(null);
  const active = preview ?? pinned;

  useEffect(() => {
    if (pinned === null) return;
    const clear = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setPinned(null);
      setPreview(null);
    };
    document.addEventListener('keydown', clear);
    return () => document.removeEventListener('keydown', clear);
  }, [pinned]);

  // Only a mouse previews on hover: a tap's emulated hover would stick after the tap.
  const onEnter = (kind: MarkKind) => (event: PointerEvent) => {
    if (event.pointerType === 'mouse') setPreview(kind);
  };
  const onLeave = (event: PointerEvent) => {
    if (event.pointerType === 'mouse') setPreview(null);
  };

  return (
    <div className="ttk" data-active={active ?? undefined}>
      <div className="ttk-row" role="group" aria-label="Key">
        {shown.map((kind) => (
          <button
            key={kind}
            type="button"
            className="ttk-btn"
            aria-pressed={pinned === kind}
            data-on={active === kind ? '' : undefined}
            data-pinned={pinned === kind ? '' : undefined}
            aria-describedby={`${id}-${kind}`}
            onPointerEnter={onEnter(kind)}
            onPointerLeave={onLeave}
            // Keyboard focus previews; the focus a click leaves behind does not.
            onFocus={(event) => {
              if (event.currentTarget.matches(':focus-visible')) setPreview(kind);
            }}
            onBlur={() => setPreview(null)}
            onClick={() => {
              // Unpinning also ends the preview the focus left behind.
              if (pinned === kind) setPreview(null);
              setPinned((now) => (now === kind ? null : kind));
            }}
          >
            <KeyIcon kind={kind} hatch={`${id}-hatch`} />
            <span className="ttk-name">{MEANING[kind].name}</span>
            <span id={`${id}-${kind}`} hidden>
              {MEANING[kind].says}
            </span>
          </button>
        ))}
      </div>
      <p className="ttk-says" aria-hidden="true">
        {active ? MEANING[active].says : AT_REST}
      </p>
    </div>
  );
}
