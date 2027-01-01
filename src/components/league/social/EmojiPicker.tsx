'use client';

import { Smile } from 'lucide-react';
import { useState, type KeyboardEvent } from 'react';

import { buttonStyles } from '@/components/ui/controlStyles';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

/** Each emoji and its name, which a screen reader says and a pointer shows. */
const EMOJI_GROUPS = [
  {
    name: 'Faces',
    emoji: [
      ['😂', 'Tears of joy'],
      ['🤣', 'Rolling on the floor laughing'],
      ['😅', 'Nervous laugh'],
      ['😀', 'Grinning'],
      ['🙂', 'Smile'],
      ['😉', 'Wink'],
      ['😎', 'Sunglasses'],
      ['🤩', 'Star eyes'],
      ['😍', 'Heart eyes'],
      ['😏', 'Smirk'],
      ['🤔', 'Thinking'],
      ['🙄', 'Eye roll'],
      ['😬', 'Grimace'],
      ['😮', 'Surprised'],
      ['😱', 'Screaming'],
      ['🫣', 'Peeking'],
      ['😴', 'Asleep'],
      ['😢', 'Crying'],
      ['😭', 'Sobbing'],
      ['😤', 'Huffing'],
      ['😡', 'Angry'],
      ['🤯', 'Mind blown'],
      ['🥳', 'Party'],
      ['🤡', 'Clown'],
    ],
  },
  {
    name: 'Hands',
    emoji: [
      ['👍', 'Thumbs up'],
      ['👎', 'Thumbs down'],
      ['👏', 'Clap'],
      ['🙌', 'Raised hands'],
      ['🤝', 'Handshake'],
      ['🙏', 'Thanks'],
      ['💪', 'Strong'],
      ['👊', 'Fist bump'],
      ['🤞', 'Fingers crossed'],
      ['👌', 'OK'],
      ['👋', 'Wave'],
      ['🤷', 'Shrug'],
      ['🤦', 'Facepalm'],
      ['👀', 'Eyes'],
      ['🫡', 'Salute'],
      ['✌️', 'Peace'],
    ],
  },
  {
    name: 'Footy and more',
    emoji: [
      ['🏉', 'Football'],
      ['🏆', 'Trophy'],
      ['🥇', 'Gold medal'],
      ['🥄', 'Wooden spoon'],
      ['🎯', 'Bullseye'],
      ['🔥', 'Fire'],
      ['🚀', 'Rocket'],
      ['📈', 'Chart rising'],
      ['📉', 'Chart falling'],
      ['🚑', 'Ambulance'],
      ['🩹', 'Bandage'],
      ['🧊', 'Ice'],
      ['🐐', 'Goat'],
      ['💀', 'Skull'],
      ['💯', 'Hundred'],
      ['🎉', 'Celebration'],
      ['❤️', 'Heart'],
      ['💔', 'Broken heart'],
      ['💰', 'Money bag'],
      ['🍺', 'Beer'],
      ['🍿', 'Popcorn'],
      ['⏰', 'Alarm clock'],
      ['✅', 'Tick'],
      ['❌', 'Cross'],
    ],
  },
] as const;

const COLUMNS = 8;
const STEPS: Partial<Record<string, number>> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -COLUMNS,
  ArrowDown: COLUMNS,
};

/**
 * Emoji for the message box, on a computer only: a phone has them on its keyboard. One Tab stop, then
 * arrow keys. Every group fills its rows, so up and down keep their column.
 */
export default function EmojiPicker({
  disabled = false,
  onSelect,
}: {
  disabled?: boolean;
  onSelect: (emoji: string) => void;
}): React.JSX.Element {
  const [open, setOpen] = useState(false);
  /** The emoji Tab comes back to. */
  const [current, setCurrent] = useState<string>(EMOJI_GROUPS[0].emoji[0][0]);

  function moveFocus(event: KeyboardEvent<HTMLDivElement>): void {
    const step = STEPS[event.key];
    if (!step) return;
    event.preventDefault();
    const buttons = [...event.currentTarget.querySelectorAll('button')];
    const next = buttons[buttons.indexOf(event.target as HTMLButtonElement) + step];
    next?.focus();
  }

  return (
    <div className="hidden shrink-0 [@media(hover:hover)_and_(pointer:fine)]:block">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          disabled={disabled}
          aria-label="Add an emoji"
          title="Add an emoji"
          className={cn(
            buttonStyles({ variant: 'ghost' }),
            'size-11 rounded-full px-0 text-muted-foreground hover:text-foreground'
          )}
        >
          <Smile className="size-5" aria-hidden="true" />
        </PopoverTrigger>
        <PopoverContent align="end" side="top" aria-label="Choose an emoji" className="w-max p-3">
          {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- Arrow keys move between the buttons inside. */}
          <div className="space-y-3" onKeyDown={moveFocus}>
            {EMOJI_GROUPS.map((group) => (
              <div key={group.name} role="group" aria-label={group.name}>
                <p aria-hidden="true" className="mb-1 text-xs font-semibold text-muted-foreground">
                  {group.name}
                </p>
                <div className="grid grid-cols-8">
                  {group.emoji.map(([emoji, name]) => (
                    <button
                      key={emoji}
                      type="button"
                      tabIndex={emoji === current ? 0 : -1}
                      onFocus={() => setCurrent(emoji)}
                      aria-label={name}
                      title={name}
                      onClick={() => {
                        setOpen(false);
                        onSelect(emoji);
                      }}
                      className={cn(
                        buttonStyles({ variant: 'ghost' }),
                        'size-9 min-h-0 px-0 text-xl font-normal'
                      )}
                    >
                      <span aria-hidden="true">{emoji}</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
