import { Lock } from 'lucide-react';

import { useVisitorZone } from '@/components/aflFixture/fixtureTime';
import { badgeStyles, focusOutline } from '@/components/ui/controlStyles';
import { SketchJumper } from '@/components/ui/SketchJumper';
import { cn } from '@/lib/utils';

import type { TokenView } from './lineupFieldTokens';
import { gameText } from './myTeamHelpers';

/** "L. Orr-Whitford": short enough for the ground, and tells two players with one surname apart. */
function shortName(name: string): { initial: string; surname: string } {
  const [first, ...rest] = name.trim().split(/\s+/);
  return rest.length > 0
    ? { initial: `${first.charAt(0)}.`, surname: rest.join(' ') }
    : { initial: '', surname: name };
}

/** OUT, BYE, POS or TEST, drawn by CSS so the button's own label is the only name it has. */
export function FlagBadge({
  flag,
  className,
}: {
  flag: TokenView['flag'];
  className?: string;
}): React.JSX.Element | null {
  if (!flag) return null;
  return (
    <span
      aria-hidden="true"
      data-glyph={flag.text}
      className={cn(
        'before:content-[attr(data-glyph)]',
        badgeStyles({ tone: flag.tone, size: 'xs' }),
        className
      )}
    />
  );
}

/**
 * One player or empty spot on the ground: a jumper with the name and game straight on the grass. The
 * one in view is on a white card. Sizes follow the ground's width (`cqw`), so a phone shows the same
 * picture without each player's game.
 */
export function Token({ view, dimmed }: { view: TokenView; dimmed: boolean }): React.JSX.Element {
  const timeZone = useVisitorZone();
  const shown = view.selected || view.focused;
  const name = view.player ? shortName(view.player.name) : { initial: '', surname: 'Empty' };
  return (
    <button
      type="button"
      aria-label={view.label}
      aria-pressed={shown}
      disabled={view.disabled}
      onClick={view.onClick}
      className={cn(
        'group rounded-cut focus-visible:outline-background disabled:cursor-default',
        focusOutline
      )}
    >
      <span
        className={cn(
          'relative flex min-h-11 min-w-11 flex-col items-center rounded-cut px-[0.9cqw] py-[0.5cqw]',
          shown ? 'bg-card text-foreground' : 'text-background'
        )}
      >
        {/* The Swap/Here badge and the empty spot's line letters repeat what the button's label already
          says. They are drawn by CSS from a data attribute, not as text, so axe's label-in-name check
          sees only "Empty" or the name, both inside the label. */}
        <span className={cn('relative flex items-center', dimmed && 'opacity-50')}>
          {view.player ? (
            // Keyed by player, so a swap or a move off the bench draws the new guernsey in rather
            // than changing it in place, and people can follow where a player went (Apple,
            // Collections). Nothing moves with reduced motion.
            <SketchJumper
              key={view.player.playerId}
              club={view.player.club}
              className="w-[clamp(1.25rem,5.2cqw,2.875rem)] motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-75 motion-safe:duration-200 motion-safe:transition-transform motion-safe:group-hover:scale-105"
            />
          ) : (
            <span
              aria-hidden="true"
              data-glyph={view.target ? '' : view.slot}
              className="flex size-[clamp(1.75rem,6cqw,3.25rem)] items-center justify-center rounded-full border-2 border-dashed border-current text-[0.6875rem] font-bold before:content-[attr(data-glyph)]"
            />
          )}
          {view.target ? (
            <span
              aria-hidden="true"
              data-glyph={view.target === 'swap' ? 'Swap' : 'Here'}
              className={`absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 before:content-[attr(data-glyph)] ${badgeStyles({ tone: 'brand', size: 'xs' })}`}
            />
          ) : null}
          {view.target ? null : (
            <FlagBadge flag={view.flag} className="absolute left-[65%] top-1/2 -translate-y-1/2" />
          )}
        </span>
        <span className="flex max-w-[24cqw] items-center gap-0.5 whitespace-nowrap text-[clamp(0.6875rem,1.75cqw,0.9375rem)] font-bold leading-[1.2] @xl:mt-[0.3cqw]">
          {view.locked ? <Lock aria-hidden="true" className="size-[0.8em] shrink-0" /> : null}
          {name.initial ? (
            <span
              aria-hidden="true"
              data-glyph={name.initial}
              className="mr-[0.08em] before:content-[attr(data-glyph)]"
            />
          ) : null}
          <span className="truncate">{name.surname}</span>
        </span>
        {view.player ? (
          <span
            aria-hidden="true"
            data-glyph={gameText(view.player, timeZone)}
            className={cn(
              'hidden whitespace-nowrap text-[clamp(0.6875rem,1.4cqw,0.75rem)] leading-[1.3] before:content-[attr(data-glyph)] @xl:block',
              shown && 'text-muted-foreground'
            )}
          />
        ) : null}
      </span>
    </button>
  );
}
