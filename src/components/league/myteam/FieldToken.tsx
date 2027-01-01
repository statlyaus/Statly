import { Lock } from 'lucide-react';

import { badgeStyles, focusOutline } from '@/components/ui/controlStyles';
import { guernseyFor } from '@/lib/clubGuernseys';

import { GuernseyIcon } from './FieldArt';
import type { TokenView } from './lineupFieldTokens';

type Surface = 'grass' | 'card';

function surname(name: string): string {
  const parts = name.trim().split(/\s+/);
  return parts.length > 1 ? parts.slice(1).join(' ') : name;
}

/** A board row under the oval: utility, interchange or bench. */
export function StripRow({
  title,
  note,
  views,
  dim,
  empty,
}: {
  title: string;
  note: string;
  views: TokenView[];
  dim: (view: TokenView) => boolean;
  empty?: string;
}): React.JSX.Element | null {
  if (views.length === 0 && !empty) return null;
  return (
    <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-2 max-md:gap-1 px-4 py-2">
      <div>
        <h4 className="text-xs font-semibold text-foreground">{title}</h4>
        <p className="text-[0.6875rem] text-muted-foreground">{note}</p>
      </div>
      {views.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(4.25rem,1fr))] gap-1 max-md:grid-cols-[repeat(auto-fill,minmax(3.25rem,1fr))]">
          {views.map((view) => (
            <li key={view.key}>
              <Token view={view} surface="card" dimmed={dim(view)} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** One player or empty spot: a guernsey (or dashed circle), flags and a surname pill. */
export function Token({
  view,
  surface,
  dimmed,
}: {
  view: TokenView;
  surface: Surface;
  dimmed: boolean;
}): React.JSX.Element {
  const onGrass = surface === 'grass';
  const pill = view.selected
    ? 'bg-warning text-warning-foreground'
    : view.target
      ? 'bg-card text-foreground ring-2 ring-product-ring'
      : onGrass
        ? view.player
          ? 'bg-card text-foreground'
          : 'bg-foreground text-background'
        : 'text-foreground';
  return (
    <button
      type="button"
      aria-label={view.label}
      aria-pressed={view.selected}
      disabled={view.disabled}
      onClick={view.onClick}
      className={`group relative flex w-full flex-col items-center rounded-cut pt-2.5 ${focusOutline} disabled:cursor-default ${
        onGrass ? 'focus-visible:outline-background' : ''
      }`}
    >
      {/* The Swap/Here badge and the empty spot's line letters repeat what the button's label already
          says. They are drawn by CSS from a data attribute, not as text, so axe's label-in-name check
          sees only "Empty" or the surname, both inside the name. */}
      {view.target ? (
        <span
          aria-hidden="true"
          data-glyph={view.target === 'swap' ? 'Swap' : 'Here'}
          className={`absolute left-1/2 top-0 z-10 -translate-x-1/2 before:content-[attr(data-glyph)] ${badgeStyles({ tone: 'brand', size: 'xs' })}`}
        />
      ) : null}
      <span
        className={`relative flex h-9 items-center justify-center ${onGrass ? '@lg:h-12' : ''}`}
      >
        {view.player ? (
          // Keyed by player, so a swap or a move off the bench draws the new guernsey in rather
          // than changing it in place, and people can follow where a player went (Apple,
          // Collections). Nothing moves with reduced motion.
          <GuernseyIcon
            key={view.player.playerId}
            guernsey={guernseyFor(view.player.club)}
            className={`h-9 w-8 ${onGrass ? '@lg:h-12 @lg:w-[2.67rem]' : ''} drop-shadow motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-75 motion-safe:duration-200 motion-safe:transition-transform ${
              view.selected ? 'motion-safe:scale-110' : 'motion-safe:group-hover:scale-105'
            } ${dimmed ? 'opacity-40' : ''}`}
          />
        ) : (
          <span
            aria-hidden="true"
            data-glyph={view.slot}
            className={`flex size-8 items-center justify-center rounded-full border-2 border-dashed text-[0.6875rem] font-bold before:content-[attr(data-glyph)] ${dimmed ? 'opacity-40' : ''} ${
              onGrass
                ? view.target
                  ? 'border-background bg-primary text-primary-foreground'
                  : 'border-background bg-foreground text-background'
                : view.target
                  ? 'border-product-ring text-foreground'
                  : 'border-border text-muted-foreground'
            }`}
          />
        )}
        {view.flag ? (
          <span
            aria-hidden="true"
            data-glyph={view.flag.text}
            className={`absolute -right-2 -top-1 before:content-[attr(data-glyph)] ${badgeStyles({
              tone: view.flag.tone,
              size: 'xs',
            })}`}
          />
        ) : null}
      </span>
      <span
        className={`mt-0.5 flex w-full min-w-0 items-center justify-center gap-0.5 rounded-sm px-1 max-md:px-0 text-[0.6875rem] font-semibold leading-[1.125rem] ${onGrass ? '@lg:text-[0.8125rem] @lg:leading-5' : ''} ${pill}`}
      >
        {view.locked ? <Lock aria-hidden="true" className="size-2.5 shrink-0" /> : null}
        <span className="min-w-0 text-center [overflow-wrap:anywhere] max-[22.4rem]:tracking-tighter">
          {view.player ? surname(view.player.name) : 'Empty'}
        </span>
      </span>
    </button>
  );
}
