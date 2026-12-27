'use client';

import Link from 'next/link';
import { useState, type ReactElement } from 'react';

import { focusOutline, textLinkStyles } from '@/components/ui/controlStyles';
import { setTipReminders } from '@/lib/tippingClient';

/** Turns the reminder email on or off. It saves as soon as it is ticked. */
export function TipReminderSwitch({ initialOn }: { readonly initialOn: boolean }): ReactElement {
  const [on, setOn] = useState(initialOn);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ text: string; verify: boolean } | null>(null);

  async function change(next: boolean) {
    if (saving) return;
    setOn(next);
    setSaving(true);
    setError(null);
    const result = await setTipReminders(next);
    setSaving(false);
    if (result.ok) return;
    setOn(!next);
    setError({ text: result.error, verify: result.code === 'email-unverified' });
  }

  return (
    <div className="border border-border bg-card p-4">
      <label className="grid cursor-pointer grid-cols-[auto_1fr] items-start gap-x-3">
        <input
          type="checkbox"
          checked={on}
          aria-busy={saving}
          aria-describedby="tip-reminder-hint"
          onChange={(event) => void change(event.target.checked)}
          className={`mt-0.5 size-5 border-border text-brand-bar ${focusOutline}`}
        />
        <span className="font-sans text-sm font-semibold text-foreground">
          Email me if I haven’t finished my tips
        </span>
      </label>
      <p id="tip-reminder-hint" className="mt-1 pl-8 font-sans text-sm text-muted-foreground">
        One email per round, the day before the first match.
      </p>
      {error ? (
        <p role="alert" className="mt-2 pl-8 font-sans text-sm text-destructive">
          {error.text}{' '}
          {error.verify ? (
            <Link href="/account" className={textLinkStyles}>
              Open your account
            </Link>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}
