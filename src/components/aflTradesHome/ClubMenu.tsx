'use client';

import { ChevronDown } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import { buttonStyles, focusOutline } from '@/components/ui/controlStyles';

/** How long a pointer choice rests before it opens. */
const SETTLE_MS = 400;
const LABEL = 'See your club’s trades';

/**
 * The home page's way in for a club fan (owner's brief, 2026-12-04): one menu of the clubs under the
 * masthead's promise, so it is on the first screen at every size. It takes the ground's primary
 * colour, sun on the cobalt masthead.
 *
 * A club picked with a mouse or a finger opens its page once the choice has rested a moment. With
 * the keyboard, some browsers change a closed select on every arrow key, so a keyboard choice opens
 * only on Enter or its Go button, which shows once a keyboard choice is waiting (a native list can
 * swallow the Enter that picks an option): a listener can hear every club without being sent to the
 * first one (WCAG 3.2.2).
 * The menu goes back to its label after it opens a club, and when the page comes back from the
 * browser's cache, so picking the same club again works. Without scripts it is a GET form to the
 * trades list, filtered to the club, with a Go button in a noscript.
 */
export function ClubMenu({ clubs }: { clubs: readonly { slug: string; name: string }[] }) {
  const router = useRouter();
  const select = useRef<HTMLSelectElement>(null);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const byKeyboard = useRef(false);
  const [waiting, setWaiting] = useState(false);

  const open = () => {
    if (pending.current) clearTimeout(pending.current);
    pending.current = null;
    setWaiting(false);
    const field = select.current;
    if (!field?.value) return;
    router.push(`/afl/trades/clubs/${encodeURIComponent(field.value)}`);
    field.value = '';
  };

  useEffect(() => {
    const reset = (event: PageTransitionEvent) => {
      if (event.persisted && select.current) select.current.value = '';
    };
    window.addEventListener('pageshow', reset);
    return () => {
      window.removeEventListener('pageshow', reset);
      if (pending.current) clearTimeout(pending.current);
    };
  }, []);

  return (
    <form
      action="/afl/trades"
      method="get"
      className="flex flex-wrap items-center gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        open();
      }}
    >
      <div className="relative w-full max-w-xs">
        <select
          ref={select}
          name="club"
          aria-label={LABEL}
          autoComplete="off"
          defaultValue=""
          onPointerDown={() => {
            byKeyboard.current = false;
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              open();
            } else if (event.key !== 'Tab') {
              byKeyboard.current = true;
            }
          }}
          onChange={(event) => {
            if (pending.current) clearTimeout(pending.current);
            pending.current = byKeyboard.current ? null : setTimeout(open, SETTLE_MS);
            setWaiting(byKeyboard.current && event.currentTarget.value !== '');
          }}
          onBlur={() => {
            if (pending.current) open();
          }}
          className={`h-12 w-full cursor-pointer appearance-none rounded-cut border-[2.5px] border-foreground bg-primary pr-11 pl-4 font-display text-base font-extrabold text-primary-foreground ${focusOutline}`}
        >
          <option value="" disabled>
            {LABEL}
          </option>
          {clubs.map(({ slug, name }) => (
            <option key={slug} value={slug}>
              {name}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden
          strokeWidth={3}
          className="pointer-events-none absolute top-1/2 right-4 size-5 -translate-y-1/2 text-primary-foreground"
        />
      </div>
      {waiting ? (
        <button type="submit" className={buttonStyles({ size: 'lg' })}>
          Go
        </button>
      ) : null}
      <noscript>
        <button type="submit" className={buttonStyles({ size: 'lg' })}>
          Go
        </button>
      </noscript>
    </form>
  );
}
