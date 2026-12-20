'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';

import {
  alertStyles,
  buttonStyles,
  chipStyles,
  fieldLabelStyles,
  fieldStyles,
  tableStyles,
} from '@/components/ui/controlStyles';
import { EmptyState } from '@/components/ui/EmptyState';
import { RowChevron } from '@/components/ui/RowChevron';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import { cn } from '@/lib/utils';
import type { TippingCompSummary } from '@/server/tipping/readModels';

import { MISSED_TIP_HINT, MISSED_TIP_LABEL } from './tippingFormat';

const RULES = ['AWAY', 'HOME', 'NONE'] as const;
type Rule = (typeof RULES)[number];

async function postJson(url: string, body: unknown) {
  try {
    const response = await authenticatedFetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const json = (await response.json().catch(() => null)) as
      { success: true; data: { id: string } } | { success: false; error?: string } | null;
    return { ok: response.ok && Boolean(json?.success), json };
  } catch {
    return {
      ok: false,
      json: { success: false as const, error: 'Check your connection and try again.' },
    };
  }
}

function errorText(json: { success: boolean; error?: string } | null, fallback: string): string {
  return json && 'error' in json && json.error ? json.error : fallback;
}

export function CompsHub({
  comps,
  initialCode,
  initialDisplayName = '',
}: {
  comps: readonly TippingCompSummary[];
  initialCode: string;
  initialDisplayName?: string;
}): React.JSX.Element {
  const router = useRouter();
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [displayName, setDisplayName] = useState(initialDisplayName);
  const [nameError, setNameError] = useState<string | null>(null);
  const [joinCode, setJoinCode] = useState(initialCode);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);

  const [compName, setCompName] = useState('');
  const [rule, setRule] = useState<Rule>('AWAY');
  const [bonus, setBonus] = useState(0);
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  function requireDisplayName(): boolean {
    if (displayName.trim()) {
      setNameError(null);
      return true;
    }
    setNameError('Enter your tipping name above first.');
    nameInputRef.current?.focus();
    return false;
  }

  async function join(event: FormEvent) {
    event.preventDefault();
    if (!requireDisplayName()) return;
    setJoining(true);
    setJoinError(null);
    try {
      const { ok, json } = await postJson('/api/tipping/comps/join', {
        code: joinCode,
        displayName,
      });
      if (!ok || !json || !json.success) {
        setJoinError(`Not joined. ${errorText(json, 'Check your connection and try again.')}`);
        return;
      }
      router.push(`/tipping/comps/${json.data.id}`);
    } finally {
      setJoining(false);
    }
  }

  async function create(event: FormEvent) {
    event.preventDefault();
    if (!requireDisplayName()) return;
    setCreating(true);
    setCreateError(null);
    try {
      const { ok, json } = await postJson('/api/tipping/comps', {
        name: compName,
        displayName,
        missedTip: rule,
        perfectRoundBonus: bonus,
      });
      if (!ok || !json || !json.success) {
        setCreateError(
          `Comp not created. ${errorText(json, 'Nothing was saved. Check your connection and try again.')}`
        );
        return;
      }
      router.push(`/tipping/comps/${json.data.id}`);
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="space-y-10">
      <section aria-labelledby="my-comps-heading" className="space-y-4">
        <h1
          id="my-comps-heading"
          className="font-display text-3xl font-black tracking-[-0.03em] text-foreground"
        >
          Your comps
        </h1>
        {comps.length === 0 ? (
          <EmptyState message="You are not in a comp yet. Start one for your mates or join one with a code below." />
        ) : (
          <div className={tableStyles.frame}>
            <table className={tableStyles.table}>
              <thead>
                <tr className={tableStyles.headRow}>
                  <th scope="col" className={tableStyles.th}>
                    Comp
                  </th>
                  <th scope="col" className={cn(tableStyles.th, tableStyles.number)}>
                    Tipsters
                  </th>
                  <th scope="col" className={cn(tableStyles.th, tableStyles.number)}>
                    Your place
                  </th>
                  <th scope="col" className={cn(tableStyles.th, tableStyles.number)}>
                    Points
                  </th>
                  <th scope="col" className={tableStyles.th}>
                    <span className="sr-only">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {comps.map((comp) => (
                  <tr key={comp.id} className={tableStyles.linkRow}>
                    <td className={tableStyles.td}>
                      <Link
                        href={`/tipping/comps/${comp.id}`}
                        className="font-display font-bold text-foreground underline-offset-4 hover:underline"
                      >
                        {comp.name}
                      </Link>
                      <span className="block font-sans text-xs text-muted-foreground">
                        {comp.season}
                        {comp.isOwner ? ', you run it' : ''}
                      </span>
                    </td>
                    <td className={cn(tableStyles.td, tableStyles.number, 'font-sans')}>
                      {comp.memberCount}
                    </td>
                    <td className={cn(tableStyles.td, tableStyles.number, 'font-sans')}>
                      {comp.myRank ?? '–'}
                    </td>
                    <td className={cn(tableStyles.td, tableStyles.number, 'font-sans')}>
                      {comp.myPoints}
                    </td>
                    <td className={cn(tableStyles.td, 'w-8')}>
                      <RowChevron />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="max-w-md space-y-2">
        <label className={fieldLabelStyles}>
          Your tipping name
          <input
            ref={nameInputRef}
            value={displayName}
            onChange={(event) => {
              setDisplayName(event.target.value);
              if (nameError && event.target.value.trim()) setNameError(null);
            }}
            maxLength={40}
            className={fieldStyles()}
            autoComplete="nickname"
            aria-describedby={
              nameError ? 'tipping-name-error tipping-name-hint' : 'tipping-name-hint'
            }
            aria-invalid={Boolean(nameError)}
          />
        </label>
        <p id="tipping-name-hint" className="font-sans text-xs text-muted-foreground">
          Shown on the ladder in any comp you join or start.
        </p>
        {nameError ? (
          <p
            id="tipping-name-error"
            role="alert"
            className={cn(alertStyles({ tone: 'error' }), 'p-3 font-sans text-sm')}
          >
            {nameError}
          </p>
        ) : null}
      </div>

      <div className="grid gap-10 md:grid-cols-2">
        <section aria-labelledby="join-heading" className="space-y-4">
          <h2 id="join-heading" className="font-display text-xl font-extrabold text-foreground">
            Join a comp
          </h2>
          <form onSubmit={join} className="space-y-4">
            <label className={fieldLabelStyles}>
              Comp code
              <input
                value={joinCode}
                onChange={(event) => setJoinCode(event.target.value)}
                className={cn(fieldStyles(), 'uppercase')}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                aria-describedby="join-code-hint"
                required
              />
            </label>
            <p id="join-code-hint" className="-mt-2 font-sans text-xs text-muted-foreground">
              Enter the 8-character code from your comp organiser, or paste their invite link.
            </p>
            {joinError ? (
              <p
                role="alert"
                className={cn(alertStyles({ tone: 'error' }), 'p-3 font-sans text-sm')}
              >
                {joinError}
              </p>
            ) : null}
            <button
              type="submit"
              disabled={joining || !joinCode.trim()}
              className={buttonStyles({ variant: 'outline' })}
            >
              {joining ? 'Joining comp' : 'Join comp'}
            </button>
          </form>
        </section>

        <section aria-labelledby="create-heading" className="space-y-4">
          <h2 id="create-heading" className="font-display text-xl font-extrabold text-foreground">
            Start a comp
          </h2>
          <form onSubmit={create} className="space-y-4">
            <label className={fieldLabelStyles}>
              Comp name
              <input
                value={compName}
                onChange={(event) => setCompName(event.target.value)}
                maxLength={60}
                className={fieldStyles()}
                autoComplete="off"
                autoCorrect="off"
                aria-describedby="create-code-hint"
                required
              />
            </label>
            <p id="create-code-hint" className="-mt-2 font-sans text-xs text-muted-foreground">
              An 8-character invite code and link are auto-generated when you start the comp.
            </p>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-foreground">
                A forgotten tip counts as
              </legend>
              <div className="flex flex-wrap gap-2">
                {RULES.map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={rule === option}
                    onClick={() => setRule(option)}
                    className={chipStyles({ picked: rule === option })}
                  >
                    {MISSED_TIP_LABEL[option]}
                  </button>
                ))}
              </div>
              <p className="font-sans text-xs text-muted-foreground">{MISSED_TIP_HINT[rule]}</p>
            </fieldset>
            <label className={fieldLabelStyles}>
              Bonus points for a perfect round
              <select
                value={bonus}
                onChange={(event) => setBonus(Number(event.target.value))}
                className={cn(fieldStyles(), 'max-w-32')}
              >
                {[0, 1, 2, 3, 4, 5].map((value) => (
                  <option key={value} value={value}>
                    {value === 0 ? 'None' : value}
                  </option>
                ))}
              </select>
            </label>
            {createError ? (
              <p
                role="alert"
                className={cn(alertStyles({ tone: 'error' }), 'p-3 font-sans text-sm')}
              >
                {createError}
              </p>
            ) : null}
            <button
              type="submit"
              disabled={creating || !compName.trim()}
              className={buttonStyles({ variant: 'primary' })}
            >
              {creating ? 'Starting comp' : 'Start comp'}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
