'use client';

import type { KeyboardEvent } from 'react';
import { ArrowLeft, ArrowRight, Pause, Play } from 'lucide-react';

import { focusOutline } from '@/components/ui/controlStyles';

import type { WinsDeckCard } from './winsDeckModel';

interface WinsDeckControlsProps {
  cards: readonly WinsDeckCard[];
  open: number;
  still: boolean;
  turning: boolean;
  onTogglePause: () => void;
  onChoose: (index: number) => void;
  onArrowKey: (event: KeyboardEvent) => void;
}

export function WinsDeckControls({
  cards,
  open,
  still,
  turning,
  onTogglePause,
  onChoose,
  onArrowKey,
}: WinsDeckControlsProps) {
  return (
    <div className="mt-5 hidden items-center gap-4 md:flex">
      {still ? null : (
        <button
          type="button"
          aria-label={turning ? 'Pause the wins' : 'Play the wins'}
          onClick={onTogglePause}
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
            onClick={() => onChoose(index)}
            onKeyDown={onArrowKey}
            className={`group/seg flex min-h-11 flex-1 cursor-pointer items-center py-5 ${focusOutline}`}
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
        onClick={() => onChoose(open - 1)}
        className={`inline-flex size-11 shrink-0 items-center justify-center rounded-cut border border-foreground hover:bg-foreground hover:text-background ${focusOutline}`}
      >
        <ArrowLeft className="size-5" aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label="Next win"
        onClick={() => onChoose(open + 1)}
        className={`inline-flex size-11 shrink-0 items-center justify-center rounded-cut border border-foreground hover:bg-foreground hover:text-background ${focusOutline}`}
      >
        <ArrowRight className="size-5" aria-hidden="true" />
      </button>
    </div>
  );
}
