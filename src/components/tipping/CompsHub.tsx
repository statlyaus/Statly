'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';

import {
  alertStyles,
  badgeStyles,
  buttonStyles,
  chipStyles,
  fieldLabelStyles,
  fieldStyles,
  tableStyles,
} from '@/components/ui/controlStyles';
import { EmptyState } from '@/components/ui/EmptyState';
import { RowChevron } from '@/components/ui/RowChevron';
import { createTippingComp, joinTippingComp } from '@/lib/tippingClient';
import { cn } from '@/lib/utils';
import type { TippingCompSummary } from '@/server/tipping/readModels';

import { CompTipsChoice } from './CompTipsChoice';
import { MISSED_TIP_HINT, MISSED_TIP_LABEL } from './tippingFormat';
import { useRefreshOnReturn } from './useRefreshOnReturn';

const RULES = ['NONE', 'AWAY', 'HOME'] as const;
const BONUS_OPTIONS = [0, 1, 2, 3, 4, 5] as const;
type Rule = (typeof RULES)[number];

/** Extracts an invite code when a user pastes a full tipping invite URL. */
function extractTippingCode(raw: string): { value: string; extracted: boolean } {
  const match = /[?&]code=([^&#]+)/i.exec(raw);
  if (!match) return { value: raw, extracted: false };
  let decoded = match[1];
  try {
    decoded = decodeURIComponent(match[1]);
  } catch {
    // Keep the raw query token if percent-encoding is malformed.
  }
  const cleaned = decoded
    .replace(/[^a-z0-9]/gi, '')
    .toUpperCase()
    .slice(0, 16);
  if (!cleaned) return { value: raw, extracted: false };
  return { value: cleaned, extracted: true };
}

function looksLikeUrl(value: string): boolean {
  return /:\/\/|\//.test(value);
}

export function CompsHub({
  comps,
  offerOwnTips = false,
  initialCode,
  initialDisplayName = '',
}: {
  comps: readonly TippingCompSummary[];
  /** Already in a comp this season, so a new one could have tips of its own. */
  offerOwnTips?: boolean;
  initialCode: string;
  initialDisplayName?: string;
}): React.JSX.Element {
  const router = useRouter();
  useRefreshOnReturn();
  const nameInputRef = useRef<HTMLInputElement>(null);
  const hasInitialCode = Boolean(initialCode.trim());
  const [displayName, setDisplayName] = useState(initialDisplayName);
  const [editingName, setEditingName] = useState(!initialDisplayName.trim());
  const [nameError, setNameError] = useState<string | null>(null);
  const [joinCode, setJoinCode] = useState(initialCode);
  const [codeExtractedFromLink, setCodeExtractedFromLink] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [joinOwnTips, setJoinOwnTips] = useState(false);
  const [createOwnTips, setCreateOwnTips] = useState(false);

  const [compName, setCompName] = useState('');
  const [rule, setRule] = useState<Rule>('NONE');
  const [bonus, setBonus] = useState(0);
  const [jokerEnabled, setJokerEnabled] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [alreadyIn, setAlreadyIn] = useState<{ compId: string; message: string } | null>(null);
  // Set at once, so a second click before the buttons redraw cannot join or start twice.
  const submittingRef = useRef(false);
  const submitting = joining || creating;

  function requireDisplayName(): boolean {
    if (displayName.trim()) {
      setNameError(null);
      return true;
    }
    setEditingName(true);
    setNameError('Enter your tipping name above first.');
    nameInputRef.current?.focus();
    queueMicrotask(() => nameInputRef.current?.focus());
    return false;
  }

  function handleJoinCodeChange(raw: string): void {
    const parsed = extractTippingCode(raw);
    setJoinCode(parsed.value);
    setCodeExtractedFromLink(parsed.extracted);
    if (joinError) setJoinError(null);
    if (alreadyIn) setAlreadyIn(null);
  }

  async function join(event: FormEvent) {
    event.preventDefault();
    if (submittingRef.current || !requireDisplayName()) return;
    submittingRef.current = true;
    setJoining(true);
    setJoinError(null);
    setAlreadyIn(null);
    const result = await joinTippingComp({
      code: joinCode,
      displayName,
      ownTips: joinOwnTips,
    });
    if (!result.ok) {
      if (result.compId) setAlreadyIn({ compId: result.compId, message: result.error });
      else setJoinError(`Not joined. ${result.error}`);
      submittingRef.current = false;
      setJoining(false);
      return;
    }
    // The forms stay locked until the comp's page replaces them.
    router.push(`/tipping/comps/${result.data.id}`);
  }

  async function create(event: FormEvent) {
    event.preventDefault();
    if (submittingRef.current || !requireDisplayName()) return;
    submittingRef.current = true;
    setCreating(true);
    setCreateError(null);
    const result = await createTippingComp({
      name: compName,
      displayName,
      missedTip: rule,
      perfectRoundBonus: bonus,
      jokerEnabled,
      ownTips: createOwnTips,
    });
    if (!result.ok) {
      setCreateError(`Comp not created. ${result.error}`);
      submittingRef.current = false;
      setCreating(false);
      return;
    }
    // The forms stay locked until the comp's page replaces them.
    router.push(`/tipping/comps/${result.data.id}`);
  }

  const missedTipSummary =
    rule === 'NONE' ? 'No points for missed tips' : `${MISSED_TIP_LABEL[rule]} for missed tips`;
  const bonusSummary = bonus === 0 ? 'no perfect-round bonus' : `+${bonus} perfect-round bonus`;
  const jokerSummary = jokerEnabled ? ' · 2× Joker round on' : '';
  const showCompactIdentity = !editingName && Boolean(displayName.trim());
  const formatCodeAsMonospace = Boolean(joinCode.trim()) && !looksLikeUrl(joinCode);

  return (
    <div className="space-y-6">
      <section aria-labelledby="my-comps-heading" className="space-y-4">
        <h1 id="my-comps-heading" className="heading-page text-foreground">
          Your comps
        </h1>
        {comps.length === 0 ? (
          <EmptyState
            layout="inline"
            message="You are not in a comp yet. Start one for your mates or join with a code below."
            detail="Your weekly tips count automatically in every comp you join."
          />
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

      {showCompactIdentity ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-cut border border-border bg-muted/40 px-4 py-3">
          <div className="min-w-0">
            <p className="font-sans text-sm text-foreground">
              Tipping as <span className="font-display font-bold">{displayName.trim()}</span>
            </p>
            <p id="tipping-name-hint" className="font-sans text-xs text-muted-foreground">
              For the next comp you join or start. Open a comp to change your name in it.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setEditingName(true);
              queueMicrotask(() => nameInputRef.current?.focus());
            }}
            className={cn(buttonStyles({ variant: 'ghost', size: 'sm' }), 'min-h-11 shrink-0')}
          >
            Change name
          </button>
        </div>
      ) : (
        <div className="space-y-2 rounded-cut border border-border bg-muted/40 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <label className={cn(fieldLabelStyles, 'flex-1 sm:max-w-md')}>
              Your tipping name
              <input
                ref={nameInputRef}
                value={displayName}
                onChange={(event) => {
                  setDisplayName(event.target.value);
                  if (nameError && event.target.value.trim()) setNameError(null);
                }}
                maxLength={40}
                placeholder="e.g. Sam"
                className={fieldStyles()}
                autoComplete="nickname"
                aria-describedby={
                  nameError ? 'tipping-name-error tipping-name-hint' : 'tipping-name-hint'
                }
                aria-invalid={Boolean(nameError)}
              />
            </label>
            {displayName.trim() ? (
              <button
                type="button"
                onClick={() => setEditingName(false)}
                className={cn(buttonStyles({ variant: 'outline', size: 'md' }), 'shrink-0')}
              >
                Done
              </button>
            ) : null}
          </div>
          <p id="tipping-name-hint" className="font-sans text-xs text-muted-foreground">
            For the next comp you join or start. Open a comp to change your name in it.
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
      )}

      <div className="grid items-start gap-6 md:grid-cols-2">
        <section
          aria-labelledby="join-heading"
          className={cn(
            'space-y-4 rounded-cut border bg-card p-6',
            hasInitialCode ? 'border-primary' : 'border-border'
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="join-heading" className="heading-card text-foreground">
              Join a comp
            </h2>
            {hasInitialCode ? (
              <span className={badgeStyles({ tone: 'accent', size: 'sm' })}>Invite link</span>
            ) : null}
          </div>
          <form onSubmit={join} className="space-y-4">
            <label className={fieldLabelStyles}>
              Comp code
              <input
                value={joinCode}
                onChange={(event) => handleJoinCodeChange(event.target.value)}
                placeholder="e.g. K7M9P2Q4 or paste invite link"
                className={cn(
                  fieldStyles(),
                  formatCodeAsMonospace && 'font-mono uppercase tracking-wider'
                )}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                aria-describedby="join-code-hint"
                required
              />
            </label>
            <p id="join-code-hint" className="-mt-2 font-sans text-xs text-muted-foreground">
              {codeExtractedFromLink
                ? 'Invite code extracted from the pasted link.'
                : 'Enter the 8-character code from your comp organiser, or paste their invite link.'}
            </p>
            {offerOwnTips ? (
              <CompTipsChoice name="join-tips" ownTips={joinOwnTips} onChange={setJoinOwnTips} />
            ) : null}
            {joinError ? (
              <p
                role="alert"
                className={cn(alertStyles({ tone: 'error' }), 'p-3 font-sans text-sm')}
              >
                {joinError}
              </p>
            ) : null}
            {alreadyIn ? (
              <div
                role="alert"
                className={cn(
                  alertStyles({ tone: 'info' }),
                  'flex flex-wrap items-center justify-between gap-3 p-3 font-sans text-sm'
                )}
              >
                {alreadyIn.message}
                <Link href={`/tipping/comps/${alreadyIn.compId}`} className={buttonStyles()}>
                  Open comp
                </Link>
              </div>
            ) : null}
            <button
              type="submit"
              disabled={submitting || !joinCode.trim()}
              className={buttonStyles({ variant: hasInitialCode ? 'primary' : 'outline' })}
            >
              {joining ? 'Joining comp' : 'Join comp'}
            </button>
          </form>
        </section>

        <section
          aria-labelledby="create-heading"
          className="space-y-4 rounded-cut border border-border bg-card p-6"
        >
          <h2 id="create-heading" className="heading-card text-foreground">
            Start a comp
          </h2>
          <form onSubmit={create} className="space-y-4">
            <label className={fieldLabelStyles}>
              Comp name
              <input
                value={compName}
                onChange={(event) => setCompName(event.target.value)}
                maxLength={60}
                placeholder="e.g. Office Tipping 2026"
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
            <div className="space-y-3 rounded-cut border border-border bg-muted/40 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-display text-xs font-bold uppercase tracking-[0.06em] text-muted-foreground">
                    Scoring rules
                  </p>
                  <p className="font-sans text-sm text-foreground">
                    {missedTipSummary} · {bonusSummary}
                    {jokerSummary}
                  </p>
                </div>
                <button
                  type="button"
                  aria-expanded={showRules}
                  aria-controls="comp-scoring-rules"
                  onClick={() => setShowRules((open) => !open)}
                  className={cn(
                    buttonStyles({ variant: 'ghost', size: 'sm' }),
                    'min-h-11 shrink-0'
                  )}
                >
                  {showRules ? 'Hide rules' : 'Customise'}
                </button>
              </div>
              {showRules ? (
                <div id="comp-scoring-rules" className="space-y-4 border-t border-border pt-4">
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
                    <p className="font-sans text-xs text-muted-foreground">
                      {MISSED_TIP_HINT[rule]}
                    </p>
                  </fieldset>
                  <fieldset className="space-y-2">
                    <legend className="text-sm font-medium text-foreground">
                      Bonus points for a perfect round
                    </legend>
                    <div className="flex flex-wrap gap-2">
                      {BONUS_OPTIONS.map((value) => (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={bonus === value}
                          onClick={() => setBonus(value)}
                          className={chipStyles({ picked: bonus === value })}
                        >
                          {value === 0 ? 'None' : `+${value}`}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                  <fieldset className="space-y-2">
                    <legend className="text-sm font-medium text-foreground">
                      Joker round (2× points once per season)
                    </legend>
                    <div className="flex flex-wrap gap-2">
                      {(
                        [
                          { value: false, label: 'Off' },
                          { value: true, label: 'On (2× round)' },
                        ] as const
                      ).map((option) => (
                        <button
                          key={option.label}
                          type="button"
                          aria-pressed={jokerEnabled === option.value}
                          onClick={() => setJokerEnabled(option.value)}
                          className={chipStyles({ picked: jokerEnabled === option.value })}
                        >
                          {option.label}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                </div>
              ) : null}
            </div>
            {offerOwnTips ? (
              <CompTipsChoice
                name="create-tips"
                ownTips={createOwnTips}
                onChange={setCreateOwnTips}
              />
            ) : null}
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
              disabled={submitting || !compName.trim()}
              className={buttonStyles({ variant: hasInitialCode ? 'outline' : 'primary' })}
            >
              {creating ? 'Starting comp' : 'Start comp'}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
