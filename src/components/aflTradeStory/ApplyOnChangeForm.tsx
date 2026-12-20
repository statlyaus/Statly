'use client';

import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useTransition,
  type ComponentProps,
  type ReactElement,
} from 'react';

/** How long a choice rests before it applies, so stepping a select with the keyboard is one page. */
const SETTLE_MS = 400;

type Props = Omit<ComponentProps<'form'>, 'action' | 'method' | 'onChange' | 'onBlur'> & {
  action: string;
  /** Each select's value in the address, so going back or forward shows what the list shows. */
  values: Readonly<Record<string, string>>;
};

/**
 * A GET form whose selects apply on their own, to the same address the form would send, without a
 * page load, so focus stays on the select. A choice applies once it has rested for a moment or focus
 * leaves the form, so arrowing through a select's choices makes one page, not one per key. Without
 * scripts it is a plain form, and its submit button (in a noscript) applies the choices. From the
 * choice until the new page lands it carries `data-filter-pending`, which dims the list
 * (tradeStory.css), so a choice shows at once that it worked.
 */
export function ApplyOnChangeForm({ action, values, children, ...props }: Props): ReactElement {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSyncedValuesKey = useRef<string | null>(null);
  const [settling, setSettling] = useState(false);
  const [loading, startLoading] = useTransition();

  const pushFormValues = useCallback(() => {
    if (!form.current) return;
    const params = new URLSearchParams();
    for (const [name, value] of new FormData(form.current)) {
      if (typeof value === 'string') params.append(name, value);
    }
    startLoading(() => router.push(`${action}?${params.toString()}`, { scroll: false }));
  }, [action, router]);

  const apply = useCallback(() => {
    if (pending.current) clearTimeout(pending.current);
    pending.current = null;
    setSettling(false);
    pushFormValues();
  }, [pushFormValues]);

  /** Starts, or starts again, the rest before a waiting choice applies. */
  const wait = useCallback(() => {
    if (pending.current) clearTimeout(pending.current);
    pending.current = setTimeout(apply, SETTLE_MS);
  }, [apply]);

  // React can tear effects down and set them up again while a choice waits: Strict Mode does it
  // straight after hydration in development, and a hidden Activity does it too. Setting up again
  // restarts the wait, so the timer the teardown cleared does not take the choice with it.
  useEffect(() => {
    if (pending.current) wait();
    return () => {
      if (pending.current) clearTimeout(pending.current);
    };
  }, [wait]);

  const valuesKey = JSON.stringify(values);
  useEffect(() => {
    // Only act on initial mount or when the URL values prop actually changed.
    if (lastSyncedValuesKey.current === valuesKey) return;
    const isInitialMount = lastSyncedValuesKey.current === null;
    lastSyncedValuesKey.current = valuesKey;

    // A choice still waiting to apply is newer than the address that just landed: keep it.
    if (pending.current) return;
    const entries = Object.entries(JSON.parse(valuesKey) as Record<string, string>);
    if (isInitialMount) {
      // If a select was changed before React finished hydrating, honour that choice instead of
      // resetting it back to the initial URL value.
      const changedBeforeHydration = entries.some(([name, value]) => {
        const field = form.current?.elements.namedItem(name);
        return field instanceof HTMLSelectElement && field.value !== value;
      });
      if (changedBeforeHydration) {
        pushFormValues();
        return;
      }
    }
    for (const [name, value] of entries) {
      const field = form.current?.elements.namedItem(name);
      if (field instanceof HTMLSelectElement && field.value !== value) field.value = value;
    }
  }, [pushFormValues, valuesKey]);

  return (
    <form
      {...props}
      ref={form}
      action={action}
      method="get"
      onChange={() => {
        wait();
        setSettling(true);
      }}
      onBlur={() => {
        if (pending.current) apply();
      }}
    >
      {children}
      {settling || loading ? <span data-filter-pending="list" hidden /> : null}
    </form>
  );
}
