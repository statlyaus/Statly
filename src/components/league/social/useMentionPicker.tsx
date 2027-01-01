'use client';

import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';

import { floatingStyles, menuItemStyles } from '@/components/ui/controlStyles';
import { isImeComposing } from '@/lib/imeComposing';
import { textToMentions } from '@/lib/socialMentions';
import { cn } from '@/lib/utils';
import type { SocialMention } from '@/types/social';

const MAX_OPTIONS = 6;
/** `@` at the start or after a space, then the name typed so far: no line break, no second `@`. */
const MENTION_QUERY = /(?:^|\s)@([^\s@][^@\n]{0,40})$/u;

interface MentionQuery {
  /** Where the `@` is. */
  start: number;
  /** The caret, where the typed name ends. */
  end: number;
  text: string;
}

/** The name being typed after an `@` just before the caret, or null when there is none. */
export function findMentionQuery(value: string, caret: number): MentionQuery | null {
  const match = MENTION_QUERY.exec(value.slice(0, caret));
  if (!match) return null;
  const text = match[1];
  return { start: caret - text.length - 1, end: caret, text };
}

interface UseMentionPickerOptions {
  /** Who can be mentioned; left out, the picker never opens (DMs, groups, the board). */
  members?: readonly SocialMention[];
  value: string;
  onValueChange: (value: string) => void;
  inputRef: RefObject<HTMLTextAreaElement | null>;
}

/**
 * League chat's `@` picker for the composer's textarea. Typing `@` and a letter lists matching
 * teams; arrows and Enter (or a click) pick one, which inserts `@Team Name ` and records it, and
 * Escape closes the list. `encode` turns each recorded name still in the text into its
 * `<@memberId>` token for sending. The textarea keeps its textbox role and points at the active
 * option with `aria-activedescendant`, as GitHub's comment box does.
 */
export function useMentionPicker({
  members,
  value,
  onValueChange,
  inputRef,
}: UseMentionPickerOptions) {
  const listboxId = useId();
  const [caret, setCaret] = useState(value.length);
  const [picked, setPicked] = useState<SocialMention[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const pendingCaretRef = useRef<number | null>(null);

  const query = members ? findMentionQuery(value, Math.min(caret, value.length)) : null;
  const needle = query?.text.toLocaleLowerCase() ?? '';
  const options = query
    ? (members ?? [])
        .filter((member) => member.teamName.toLocaleLowerCase().includes(needle))
        .slice(0, MAX_OPTIONS)
    : [];
  const open = query !== null && options.length > 0 && dismissedAt !== query.start;
  const active = open ? options[Math.min(activeIndex, options.length - 1)] : undefined;
  const optionId = (member: SocialMention) => `${listboxId}-${member.memberId}`;

  useLayoutEffect(() => {
    const position = pendingCaretRef.current;
    const input = inputRef.current;
    if (position === null || !input) return;
    pendingCaretRef.current = null;
    input.focus();
    input.setSelectionRange(position, position);
  }, [inputRef, value]);

  function trackCaret(input: HTMLTextAreaElement): void {
    const next = input.selectionStart ?? input.value.length;
    if (next !== caret) setActiveIndex(0);
    setCaret(next);
    if (dismissedAt !== null && findMentionQuery(input.value, next)?.start !== dismissedAt) {
      setDismissedAt(null);
    }
  }

  function select(member: SocialMention): void {
    if (!query) return;
    const inserted = `@${member.teamName} `;
    const nextCaret = query.start + inserted.length;
    pendingCaretRef.current = nextCaret;
    setCaret(nextCaret);
    setActiveIndex(0);
    setPicked((current) =>
      current.some((entry) => entry.memberId === member.memberId) ? current : [...current, member]
    );
    onValueChange(value.slice(0, query.start) + inserted + value.slice(query.end));
  }

  /** Puts text where the caret is, over any selection, and gives the box its focus back. Past the limit it puts nothing. */
  function insert(text: string, maxLength: number): void {
    const input = inputRef.current;
    if (!input) return;
    const { selectionStart: start, selectionEnd: end } = input;
    const next = value.slice(0, start) + text + value.slice(end);
    input.focus();
    if (next.length > maxLength) return;
    const nextCaret = start + text.length;
    setCaret(nextCaret);
    if (next === value) {
      // Nothing renders, so the caret moves now.
      input.setSelectionRange(nextCaret, nextCaret);
      return;
    }
    pendingCaretRef.current = nextCaret;
    onValueChange(next);
  }

  /** Handles the picker's keys; true when it used the key, so the composer leaves it alone. */
  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>): boolean {
    if (!open || !query || isImeComposing(event)) return false;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActiveIndex((index) => (index + step + options.length) % options.length);
      return true;
    }
    if ((event.key === 'Enter' && !event.shiftKey) || event.key === 'Tab') {
      event.preventDefault();
      if (active) select(active);
      return true;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      // Closing the list should not also close the sheet or widget the chat sits in.
      event.stopPropagation();
      setDismissedAt(query.start);
      return true;
    }
    return false;
  }

  const listbox: ReactNode = (
    <>
      {open ? (
        <div className={cn(floatingStyles(), 'absolute bottom-full left-0 z-20 mb-1 w-64 p-1')}>
          <div id={listboxId} role="listbox" aria-label="Teams to mention">
            {options.map((member) => (
              <button
                key={member.memberId}
                id={optionId(member)}
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={member.memberId === active?.memberId}
                className={menuItemStyles({ position: 'aria-selected' })}
                // Keep focus (and the caret) in the textarea.
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActiveIndex(options.indexOf(member))}
                onClick={() => select(member)}
              >
                <span className="truncate">{member.teamName}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {members ? (
        <p aria-live="polite" className="sr-only">
          {open
            ? `${options.length} ${options.length === 1 ? 'team' : 'teams'} to mention. Up and down arrows to choose, Enter to pick.`
            : ''}
        </p>
      ) : null}
    </>
  );

  return {
    listbox,
    /** Spread on the textarea. */
    inputProps: members
      ? {
          'aria-autocomplete': 'list' as const,
          'aria-controls': open ? listboxId : undefined,
          'aria-activedescendant': active ? optionId(active) : undefined,
          onSelect: (event: { currentTarget: HTMLTextAreaElement }) =>
            trackCaret(event.currentTarget),
        }
      : {},
    trackCaret,
    insert,
    handleKeyDown,
    encode: (text: string) => textToMentions(text, picked),
    reset: () => setPicked([]),
  };
}
