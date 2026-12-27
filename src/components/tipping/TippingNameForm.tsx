'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

import {
  alertStyles,
  buttonStyles,
  fieldLabelStyles,
  fieldStyles,
} from '@/components/ui/controlStyles';
import { renameMeInTippingComp } from '@/lib/tippingClient';
import { cn } from '@/lib/utils';

/** Changes the name the other tipsters in one comp see. */
export function TippingNameForm({
  compId,
  name,
}: {
  readonly compId: string;
  readonly name: string;
}): React.JSX.Element {
  const router = useRouter();
  const [value, setValue] = useState(name);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const next = value.replace(/\s+/g, ' ').trim();

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage(null);
    const result = await renameMeInTippingComp(compId, next);
    setBusy(false);
    setMessage(
      result.ok
        ? { tone: 'success', text: `You show as ${next} in this comp.` }
        : { tone: 'error', text: `Name not changed. ${result.error}` }
    );
    if (result.ok) router.refresh();
  }

  return (
    <section
      aria-labelledby="tipping-name-heading"
      className="space-y-4 rounded-cut border border-border bg-card p-6"
    >
      <h2 id="tipping-name-heading" className="heading-card text-foreground">
        Your name in this comp
      </h2>
      <form onSubmit={save} className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className={cn(fieldLabelStyles, 'flex-1 sm:max-w-md')}>
          Tipping name
          <input
            value={value}
            onChange={(event) => setValue(event.target.value)}
            maxLength={40}
            autoComplete="nickname"
            className={fieldStyles()}
            aria-describedby="tipping-name-hint"
          />
        </label>
        <button
          type="submit"
          disabled={busy || !next || next === name}
          className={cn(buttonStyles({ variant: 'outline' }), 'shrink-0')}
        >
          Change name
        </button>
      </form>
      <p id="tipping-name-hint" className="font-sans text-xs text-muted-foreground">
        A nickname is fine. Your other comps keep the name you gave them.
      </p>
      {message ? (
        <p
          role={message.tone === 'error' ? 'alert' : 'status'}
          className={cn(alertStyles({ tone: message.tone }), 'p-3 font-sans text-sm')}
        >
          {message.text}
        </p>
      ) : null}
    </section>
  );
}
