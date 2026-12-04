'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition, type ComponentProps } from 'react';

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
export function ApplyOnChangeForm({ action, values, children, ...props }: Props) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [settling, setSettling] = useState(false);
  const [loading, startLoading] = useTransition();

  const apply = () => {
    if (pending.current) clearTimeout(pending.current);
    pending.current = null;
    setSettling(false);
    if (!form.current) return;
    const params = new URLSearchParams();
    for (const [name, value] of new FormData(form.current)) {
      if (typeof value === 'string') params.append(name, value);
    }
    startLoading(() => router.push(`${action}?${params.toString()}`, { scroll: false }));
  };

  useEffect(
    () => () => {
      if (pending.current) clearTimeout(pending.current);
    },
    []
  );

  const valuesKey = JSON.stringify(values);
  useEffect(() => {
    // A choice still waiting to apply is newer than the address that just landed: keep it.
    if (pending.current) return;
    for (const [name, value] of Object.entries(JSON.parse(valuesKey) as Record<string, string>)) {
      const field = form.current?.elements.namedItem(name);
      if (field instanceof HTMLSelectElement && field.value !== value) field.value = value;
    }
  }, [valuesKey]);

  return (
    <form
      {...props}
      ref={form}
      action={action}
      method="get"
      onChange={() => {
        if (pending.current) clearTimeout(pending.current);
        pending.current = setTimeout(apply, SETTLE_MS);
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
