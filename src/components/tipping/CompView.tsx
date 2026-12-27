'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { roundIn, roundName } from '@/components/aflFixture/roundNames';
import { ClubSquare } from '@/components/ui/ClubSquare';
import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import {
  alertStyles,
  badgeStyles,
  buttonStyles,
  chipStyles,
  fieldLabelStyles,
  fieldStyles,
  tableStyles,
} from '@/components/ui/controlStyles';
import { ShareButton } from '@/components/ui/ShareButton';
import { tippingCompInviteUrl } from '@/lib/statlyOrigins';
import { getTeamAbbreviation } from '@/lib/teamLogos';
import {
  leaveTippingComp,
  removeTippingCompMember,
  renewTippingComp,
  rotateTippingCompInvite,
  setOwnTipsInTippingComp,
  updateTippingComp,
  type TippingActionResult,
  type UpdateTippingCompInput,
} from '@/lib/tippingClient';
import { cn } from '@/lib/utils';
import type { TippingCompView } from '@/server/tipping/readModels';

import { MISSED_TIP_HINT, MISSED_TIP_LABEL } from './tippingFormat';
import { CompTipsChoice } from './CompTipsChoice';
import { TippingNameForm } from './TippingNameForm';
import { useRefreshOnReturn } from './useRefreshOnReturn';

const RULES = ['NONE', 'AWAY', 'HOME'] as const;
const MAX_NAMES = 20;
const BONUS_OPTIONS = [0, 1, 2, 3, 4, 5] as const;

/** "Sam, Alex and Jess", or "Sam, Alex, Jess and 40 others" in a big comp. */
function listNames(names: readonly string[]): string {
  const shown = names.slice(0, MAX_NAMES);
  const rest = names.length - shown.length;
  return new Intl.ListFormat('en-AU').format(
    rest > 0 ? [...shown, `${rest} ${rest === 1 ? 'other' : 'others'}`] : shown
  );
}

export function CompView({ view }: { view: TippingCompView }): React.JSX.Element {
  const router = useRouter();
  const { confirm, dialog } = useConfirmDialog();
  const { comp } = view;
  const continuesIn = view.renewal?.continuesIn ?? null;
  const carriedFrom = view.renewal?.carriedFrom ?? null;
  const nextSeason = view.renewal?.nextSeason ?? null;
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [name, setName] = useState(comp.name);
  const [rule, setRule] = useState(comp.missedTip);
  const [bonus, setBonus] = useState(comp.perfectRoundBonus);
  const [jokerEnabled, setJokerEnabled] = useState(Boolean(comp.jokerEnabled));
  const [renewName, setRenewName] = useState(comp.name);
  const [busy, setBusy] = useState(false);
  // Shown from the click on, not from when the page has been read again.
  const [ownTips, setOwnTips] = useState(view.myTips.own);

  useRefreshOnReturn();

  useEffect(() => setOwnTips(view.myTips.own), [view.myTips.own]);

  useEffect(() => {
    setName(comp.name);
    setRenewName(comp.name);
    setRule(comp.missedTip);
    setBonus(comp.perfectRoundBonus);
    setJokerEnabled(Boolean(comp.jokerEnabled));
  }, [comp.name, comp.missedTip, comp.perfectRoundBonus, comp.jokerEnabled]);

  const hasSettingsChanges =
    name.trim() !== comp.name ||
    (!comp.rulesLocked &&
      (rule !== comp.missedTip ||
        bonus !== comp.perfectRoundBonus ||
        jokerEnabled !== Boolean(comp.jokerEnabled)));

  const roundIndex = view.round === null ? -1 : view.rounds.indexOf(view.round);
  const previous = roundIndex > 0 ? view.rounds[roundIndex - 1] : null;
  const next =
    roundIndex >= 0 && roundIndex < view.rounds.length - 1 ? view.rounds[roundIndex + 1] : null;
  const lockedMatches = view.roundMatches.filter((match) => match.locked);
  const lastWinners = view.roundWinners.at(-1);
  const nameOf = (round: number) => roundName(roundIn(round, view.lastHomeAwayRound));
  const winners = view.finished
    ? view.ladder.filter((row) => row.rank === 1 && row.points > 0)
    : [];
  const me = view.ladder.find((row) => row.isMe);
  const stillToTip = view.stillToTip ?? [];

  async function run(
    action: () => Promise<TippingActionResult<unknown>>,
    done: string,
    failed: string
  ) {
    setBusy(true);
    setMessage(null);
    try {
      const result = await action();
      setMessage(
        result.ok
          ? { tone: 'success', text: done }
          : {
              tone: 'error',
              text: `${failed} ${result.error}`,
            }
      );
      if (result.ok) router.refresh();
      return result.ok;
    } finally {
      setBusy(false);
    }
  }

  async function saveSettings() {
    const changes: UpdateTippingCompInput = {
      ...(name.trim() !== comp.name ? { name } : {}),
      ...(!comp.rulesLocked && rule !== comp.missedTip ? { missedTip: rule } : {}),
      ...(!comp.rulesLocked && bonus !== comp.perfectRoundBonus
        ? { perfectRoundBonus: bonus }
        : {}),
      ...(!comp.rulesLocked && jokerEnabled !== Boolean(comp.jokerEnabled) ? { jokerEnabled } : {}),
    };
    await run(
      () => updateTippingComp(comp.id, changes),
      'Comp settings saved.',
      'Settings not saved.'
    );
  }

  async function changeTips(own: boolean) {
    if (
      !own &&
      !(await confirm({
        title: `Use your usual tips in ${comp.name}?`,
        description:
          'Tips you changed for this comp go back to your usual ones. Matches that have started keep the tips they had.',
        confirmLabel: 'Use my usual tips',
      }))
    ) {
      return;
    }
    setOwnTips(own);
    const saved = await run(
      () => setOwnTipsInTippingComp(comp.id, own),
      own
        ? `You can now pick different tips for ${comp.name}.`
        : `Your usual tips now count in ${comp.name}.`,
      'Nothing changed.'
    );
    if (!saved) setOwnTips(!own);
  }

  async function rotateCode() {
    const ok = await confirm({
      title: 'Issue a new comp code?',
      description:
        'The current code and invite link stop working. Tipsters already in the comp stay in.',
      confirmLabel: 'Issue new code',
    });
    if (!ok) return;
    await run(
      () => rotateTippingCompInvite(comp.id),
      'New comp code issued. The old one no longer works.',
      'Code not changed.'
    );
  }

  async function removeMember(userId: string, memberName: string) {
    const ok = await confirm({
      title: `Remove ${memberName}?`,
      description: `${memberName} leaves the ladder${continuesIn ? '' : ' and the comp code changes so they cannot rejoin with it'}. Their tips are kept for their other comps.`,
      confirmLabel: 'Remove tipster',
      tone: 'danger',
    });
    if (!ok) return;
    await run(
      () => removeTippingCompMember(comp.id, userId),
      continuesIn
        ? `${memberName} removed.`
        : `${memberName} removed. Share the new code with anyone still to join.`,
      'Tipster not removed.'
    );
  }

  async function renew() {
    if (nextSeason === null) return;
    const newName = renewName.trim();
    const ok = await confirm({
      title: `Renew ${comp.name} for ${nextSeason}?`,
      description: `${newName || comp.name} starts for ${nextSeason} with the same rules and everyone in it now. It gets a new code; this comp stays as the ${comp.season} ladder.`,
      confirmLabel: `Renew for ${nextSeason}`,
    });
    if (!ok) return;
    setBusy(true);
    setMessage(null);
    try {
      const result = await renewTippingComp(
        comp.id,
        newName && newName !== comp.name ? { name: newName } : {}
      );
      if (!result.ok) {
        setMessage({ tone: 'error', text: `Comp not renewed. ${result.error}` });
        return;
      }
      router.push(`/tipping/comps/${result.data.id}`);
    } finally {
      setBusy(false);
    }
  }

  async function leave() {
    const alone = view.ladder.length === 1;
    const ok = await confirm({
      title: alone ? `Delete ${comp.name}?` : `Leave ${comp.name}?`,
      description: alone
        ? 'You are the last tipster, so leaving deletes the comp. This cannot be undone.'
        : 'You come off this ladder. Your tips still count in your other comps.',
      confirmLabel: alone ? 'Delete comp' : 'Leave comp',
      tone: 'danger',
    });
    if (!ok) return;
    const left = await run(
      () => leaveTippingComp(comp.id),
      alone ? 'Comp deleted.' : 'You left the comp.',
      alone ? 'Comp not deleted.' : 'You are still in the comp.'
    );
    if (left) router.push('/tipping/comps');
  }

  return (
    <div className="space-y-10">
      {dialog}
      <header className="space-y-3">
        <p className="font-display text-[0.6875rem] font-bold uppercase tracking-[0.1em] text-muted-foreground">
          {comp.season} tipping comp
        </p>
        <h1 className="heading-page break-words text-foreground">{comp.name}</h1>
        {continuesIn || !comp.inviteCode ? null : (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 font-sans text-sm text-foreground">
            <span>
              Comp code{' '}
              <strong className="select-all font-display font-extrabold tracking-[0.08em]">
                {comp.inviteCode}
              </strong>
            </span>
            <ShareButton
              title={`Join ${comp.name} on Statly tipping`}
              text={`Join my tipping comp ${comp.name} with code ${comp.inviteCode}.`}
              url={tippingCompInviteUrl(comp.inviteCode)}
              label="Share invite"
              size="sm"
            />
          </div>
        )}
        <p className="font-sans text-sm text-muted-foreground">
          One point per correct tip, finals included. A draw gives everyone who tipped the point.{' '}
          {MISSED_TIP_HINT[comp.missedTip]}
          {comp.perfectRoundBonus > 0
            ? ` A perfect round adds ${comp.perfectRoundBonus === 1 ? 'one bonus point' : `${comp.perfectRoundBonus} bonus points`}.`
            : ''}
          {comp.jokerEnabled ? ' Each tipster can play one 2× Joker round per season.' : ''}
        </p>
      </header>

      {winners.length > 0 ? (
        <p className="border-y border-foreground py-4 font-display text-lg font-extrabold text-foreground">
          {winners.length === 1
            ? `${winners[0].name} won the ${comp.season} comp`
            : `${listNames(winners.map((row) => row.name))} shared the ${comp.season} comp`}{' '}
          on {winners[0].points} {winners[0].points === 1 ? 'point' : 'points'}.
        </p>
      ) : null}

      {continuesIn ? (
        <p className={cn(alertStyles({ tone: 'info' }), 'p-4 font-sans text-sm')}>
          This comp continues in {continuesIn.season}.{' '}
          {continuesIn.compId ? (
            <Link
              href={`/tipping/comps/${continuesIn.compId}`}
              className="font-bold underline underline-offset-4"
            >
              Go to the {continuesIn.season} comp
            </Link>
          ) : null}
        </p>
      ) : null}

      {carriedFrom ? (
        <p className={cn(alertStyles({ tone: 'info' }), 'p-4 font-sans text-sm')}>
          Carried over from {carriedFrom.season}
          {comp.isOwner
            ? ' with everyone who was in it.'
            : '. Not tipping this season? You can leave the comp at the bottom of this page.'}{' '}
          {carriedFrom.compId ? (
            <Link
              href={`/tipping/comps/${carriedFrom.compId}`}
              className="font-bold underline underline-offset-4"
            >
              See the {carriedFrom.season} ladder
            </Link>
          ) : null}
        </p>
      ) : null}

      {message ? (
        <p
          role={message.tone === 'error' ? 'alert' : 'status'}
          className={cn(alertStyles({ tone: message.tone }), 'p-4 font-sans text-sm')}
        >
          {message.text}
        </p>
      ) : null}

      <section aria-labelledby="ladder-heading" className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="ladder-heading" className="heading-card text-foreground">
            {view.finished ? 'Final ladder' : 'Ladder'}
          </h2>
          {lastWinners ? (
            <p className="font-sans text-sm text-muted-foreground">
              {nameOf(lastWinners.round)} top tipster: {lastWinners.names.join(', ')}
            </p>
          ) : null}
        </div>
        <div className={tableStyles.frame}>
          <table className={tableStyles.table}>
            <thead>
              <tr className={tableStyles.headRow}>
                <th scope="col" className={cn(tableStyles.th, tableStyles.number, 'w-12')}>
                  <abbr title="Place">#</abbr>
                </th>
                <th scope="col" className={tableStyles.th}>
                  Tipster
                </th>
                <th scope="col" className={cn(tableStyles.th, tableStyles.number)}>
                  Points
                </th>
                <th scope="col" className={cn(tableStyles.th, tableStyles.number)}>
                  Margin
                </th>
                <th
                  scope="col"
                  className={cn(tableStyles.th, tableStyles.number, 'hidden sm:table-cell')}
                >
                  <abbr title="Rounds tipped perfectly">Perfect</abbr>
                </th>
                <th
                  scope="col"
                  className={cn(tableStyles.th, tableStyles.number, 'hidden sm:table-cell')}
                >
                  <abbr title="Current run of correct tips">Streak</abbr>
                </th>
                {comp.isOwner ? (
                  <th scope="col" className={tableStyles.th}>
                    <span className="sr-only">Remove</span>
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {view.ladder.map((row) => (
                <tr
                  key={row.userId}
                  className={cn(tableStyles.row, row.isMe && 'bg-warning text-warning-foreground')}
                >
                  <td className={cn(tableStyles.td, tableStyles.number, 'font-sans')}>
                    {row.rank ?? '–'}
                  </td>
                  <td className={cn(tableStyles.td, 'font-display font-bold')}>
                    {row.name}
                    {row.isMe ? <span className="sr-only"> (you)</span> : null}
                  </td>
                  <td className={cn(tableStyles.td, tableStyles.number, 'font-sans')}>
                    {row.points}
                  </td>
                  <td className={cn(tableStyles.td, tableStyles.number, 'font-sans')}>
                    {row.marginError}
                  </td>
                  <td
                    className={cn(
                      tableStyles.td,
                      tableStyles.number,
                      'hidden font-sans sm:table-cell'
                    )}
                  >
                    {row.perfectRounds}
                  </td>
                  <td
                    className={cn(
                      tableStyles.td,
                      tableStyles.number,
                      'hidden font-sans sm:table-cell'
                    )}
                  >
                    {row.currentStreak}
                  </td>
                  {comp.isOwner ? (
                    <td className={cn(tableStyles.td, 'text-right')}>
                      {row.isMe ? null : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => removeMember(row.userId, row.name)}
                          className={buttonStyles({ variant: 'ghost', size: 'xs' })}
                        >
                          Remove
                        </button>
                      )}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="font-sans text-sm text-muted-foreground">
          Margin adds up how far out each person was on the first match of every round. A blank
          margin counts as 0. If points are level, the lower margin is ahead.
        </p>
      </section>

      {view.round !== null ? (
        <section aria-labelledby="round-picks-heading" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 id="round-picks-heading" className="heading-card text-foreground">
              {nameOf(view.round)} tips
            </h2>
            <nav aria-label="Rounds" className="flex gap-2">
              {previous !== null ? (
                <Link
                  href={`/tipping/comps/${comp.id}?round=${previous}`}
                  className={buttonStyles({ variant: 'outline', size: 'sm' })}
                >
                  {nameOf(previous)}
                </Link>
              ) : null}
              {next !== null ? (
                <Link
                  href={`/tipping/comps/${comp.id}?round=${next}`}
                  className={buttonStyles({ variant: 'outline', size: 'sm' })}
                >
                  {nameOf(next)}
                </Link>
              ) : null}
            </nav>
          </div>
          {stillToTip.length > 0 ? (
            <p className="font-sans text-sm text-foreground">
              Still to tip:{' '}
              {listNames(
                stillToTip.map(
                  (row) => `${row.name} (${row.matches} ${row.matches === 1 ? 'match' : 'matches'})`
                )
              )}
              . Only you can see this.
            </p>
          ) : null}
          {lockedMatches.length === 0 ? (
            <p className="font-sans text-sm text-muted-foreground">
              Tips show here once each match locks at the bounce, so nobody can copy them.
            </p>
          ) : (
            <div className={tableStyles.frame}>
              <table className={tableStyles.table}>
                <thead>
                  <tr className={tableStyles.headRow}>
                    <th
                      scope="col"
                      className={cn(
                        tableStyles.th,
                        'sticky left-0 z-20 bg-muted shadow-[1px_0_0_0_var(--border)]'
                      )}
                    >
                      Tipster
                    </th>
                    {lockedMatches.map((match) => (
                      <th key={match.matchUid} scope="col" className={tableStyles.th}>
                        <abbr title={`${match.homeTeam} v ${match.awayTeam}`}>
                          {getTeamAbbreviation(match.homeTeam)} v{' '}
                          {getTeamAbbreviation(match.awayTeam)}
                        </abbr>
                        {match.homePoints !== null &&
                        match.homePoints !== undefined &&
                        match.awayPoints !== null &&
                        match.awayPoints !== undefined ? (
                          <span className="mt-0.5 block font-sans text-[0.6875rem] font-normal tabular-nums text-muted-foreground">
                            {match.homePoints}–{match.awayPoints}
                          </span>
                        ) : null}
                      </th>
                    ))}
                    <th scope="col" className={cn(tableStyles.th, tableStyles.number)}>
                      Points
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {view.roundPicks.map((row) => (
                    <tr key={row.userId} className={tableStyles.row}>
                      <th
                        scope="row"
                        className={cn(
                          tableStyles.td,
                          'sticky left-0 z-[1] bg-card font-display font-bold shadow-[1px_0_0_0_var(--border)]'
                        )}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <span>{row.name}</span>
                          {row.jokerPlayed ? (
                            <span className={badgeStyles({ tone: 'accent', size: 'xs' })}>2×</span>
                          ) : null}
                        </span>
                      </th>
                      {lockedMatches.map((match) => {
                        const pick = row.picks[match.matchUid];
                        const tone =
                          pick?.outcome === 'correct'
                            ? { tone: 'accent' as const, label: 'Correct' }
                            : pick?.outcome === 'wrong'
                              ? { tone: 'muted' as const, label: 'Wrong' }
                              : pick?.outcome === 'draw'
                                ? { tone: 'muted' as const, label: 'Draw' }
                                : null;
                        return (
                          <td
                            key={match.matchUid}
                            className={cn(tableStyles.td, 'whitespace-nowrap')}
                          >
                            {pick?.pickedClub ? (
                              <span className="inline-flex items-center gap-2">
                                <ClubSquare club={pick.pickedClub} />
                                {pick.auto ? (
                                  <span className="font-sans text-xs text-muted-foreground">
                                    auto
                                  </span>
                                ) : null}
                                {tone ? (
                                  <span
                                    className={badgeStyles({
                                      tone: tone.tone,
                                      size: 'xs',
                                      caps: false,
                                    })}
                                  >
                                    {tone.label}
                                  </span>
                                ) : null}
                              </span>
                            ) : (
                              <span className="font-sans text-xs text-muted-foreground">
                                No tip
                              </span>
                            )}
                          </td>
                        );
                      })}
                      <td className={cn(tableStyles.td, tableStyles.number, 'font-sans')}>
                        {row.points}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {view.myTips.offered ? (
        <section
          aria-labelledby="my-tips-heading"
          className="space-y-4 rounded-cut border border-border bg-card p-6"
        >
          <h2 id="my-tips-heading" className="heading-card break-words text-foreground">
            Your settings in {comp.name}
          </h2>
          <CompTipsChoice
            name="comp-tips"
            ownTips={ownTips}
            disabled={busy}
            onChange={(own) => void changeTips(own)}
          />
          <p className="font-sans text-sm text-muted-foreground">
            You can change this at any time. Matches that have started keep the tips they had.
          </p>
          {!ownTips && view.myTips.kept.length > 0 ? (
            <div className={cn(alertStyles({ tone: 'info' }), 'p-4 font-sans text-sm')}>
              <p>
                {view.myTips.kept.length === 1
                  ? 'One tip you picked for this comp still counts here:'
                  : `${view.myTips.kept.length} tips you picked for this comp still count here:`}
              </p>
              <ul className="mt-1 list-disc pl-5">
                {view.myTips.kept.map((tip) => (
                  <li key={tip.matchUid}>
                    {tip.homeTeam} v {tip.awayTeam}, where you have {tip.pickedClub}
                    {tip.margin === null ? '' : ` by ${tip.margin}`}
                  </li>
                ))}
              </ul>
              <p className="mt-1">To change this, pick different tips for this comp again.</p>
            </div>
          ) : null}
          {ownTips && !busy ? (
            <Link
              href={`/tipping/play?season=${comp.season}&comp=${comp.id}`}
              className={buttonStyles({ variant: 'outline' })}
            >
              Tip for this comp
            </Link>
          ) : null}
        </section>
      ) : null}

      {me ? <TippingNameForm compId={comp.id} name={me.name} /> : null}

      {comp.isOwner ? (
        <section
          aria-labelledby="settings-heading"
          className="space-y-4 rounded-cut border border-border bg-card p-6"
        >
          <h2 id="settings-heading" className="heading-card text-foreground">
            Comp settings
          </h2>
          <label className={cn(fieldLabelStyles, 'max-w-md')}>
            Comp name
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={60}
              placeholder="e.g. Office Tipping 2026"
              className={fieldStyles()}
              autoComplete="off"
              autoCorrect="off"
            />
          </label>
          {comp.rulesLocked ? (
            <p className="font-sans text-sm text-muted-foreground">
              Scoring rules are locked because the {comp.season} season has started.
            </p>
          ) : (
            <>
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
            </>
          )}
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={busy || !name.trim() || !hasSettingsChanges}
              onClick={saveSettings}
              className={buttonStyles({ variant: 'primary' })}
            >
              Save settings
            </button>
            {continuesIn || !comp.inviteCode ? null : (
              <button
                type="button"
                disabled={busy}
                onClick={rotateCode}
                className={buttonStyles({ variant: 'outline' })}
              >
                Issue new code
              </button>
            )}
          </div>
        </section>
      ) : null}

      {comp.isOwner && nextSeason !== null ? (
        <section
          aria-labelledby="renew-heading"
          className="space-y-4 rounded-cut border border-border bg-card p-6"
        >
          <h2 id="renew-heading" className="heading-card text-foreground">
            Renew for {nextSeason}
          </h2>
          <p className="font-sans text-sm text-muted-foreground">
            Start this comp again for {nextSeason} with the same rules and everyone in it now. It
            gets a new code, and this page stays as the {comp.season} ladder.
          </p>
          <label className={cn(fieldLabelStyles, 'max-w-md')}>
            Name for {nextSeason}
            <input
              value={renewName}
              onChange={(event) => setRenewName(event.target.value)}
              maxLength={60}
              className={fieldStyles()}
              autoComplete="off"
              autoCorrect="off"
            />
          </label>
          <button
            type="button"
            disabled={busy}
            onClick={renew}
            className={buttonStyles({ variant: 'primary' })}
          >
            Renew for {nextSeason}
          </button>
        </section>
      ) : null}

      {!comp.isOwner || view.ladder.length === 1 ? (
        <section
          aria-labelledby="leave-heading"
          className="space-y-3 rounded-cut border border-destructive/60 bg-card p-6"
        >
          <h2 id="leave-heading" className="heading-card text-foreground">
            {comp.isOwner ? 'Delete comp' : 'Leave comp'}
          </h2>
          <button
            type="button"
            disabled={busy}
            onClick={leave}
            className={buttonStyles({ variant: 'danger' })}
          >
            {comp.isOwner ? 'Delete comp' : 'Leave comp'}
          </button>
        </section>
      ) : null}
    </div>
  );
}
