'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import { fetchApi } from '@/lib/api';
import type {
  CommissionerLeague,
  CommissionerLeagueMember,
  CommissionerNextSeason,
} from '@/server/leagues/commissionerReadModel';
import { alertStyles, buttonStyles, fieldStyles, tableStyles } from '@/components/ui/controlStyles';
import { ShareButton } from '@/components/ui/ShareButton';
import { INVITE_ACCESS_SUMMARY, INVITE_CLOSED_REASONS } from '@/lib/leagues/inviteAccess';
import { leagueJoinUrl } from '@/lib/statlyOrigins';
import { cn } from '@/lib/utils';

interface CommissionerWorkspaceProps {
  leagues: CommissionerLeague[];
  selectedLeagueId: string;
}

type Feedback = { kind: 'status' | 'alert'; message: string } | null;

const dateFormatter = new Intl.DateTimeFormat('en-AU', { dateStyle: 'medium' });

function newInviteCodeMessage(inviteCode: string): string {
  return `The new invite code is ${inviteCode}. The old code and link no longer work.`;
}

export default function CommissionerWorkspace({
  leagues,
  selectedLeagueId,
}: CommissionerWorkspaceProps) {
  const router = useRouter();
  const { confirm, dialog } = useConfirmDialog();
  const [feedback, setFeedback] = useState<Feedback>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const alertRef = useRef<HTMLParagraphElement>(null);
  const [pendingUserId, setPendingUserId] = useState<string | null>(null);
  const [isStartingSeason, setIsStartingSeason] = useState(false);
  const [isChangingCode, setIsChangingCode] = useState(false);

  // The button that was pressed was switched off while the change saved, or went with its row, and
  // either drops its focus.
  useEffect(() => {
    if (feedback) (feedback.kind === 'status' ? statusRef : alertRef).current?.focus();
  }, [feedback]);

  const league = leagues.find((candidate) => candidate.id === selectedLeagueId) ?? leagues[0];

  const runMemberAction = async (
    member: CommissionerLeagueMember,
    change:
      | { action: 'removeMember' | 'transferOwnership' }
      | { action: 'updateMember'; updates: { role: 'admin' | 'member' } },
    successMessage: string
  ) => {
    setFeedback(null);
    setPendingUserId(member.userId);
    try {
      const response = await fetchApi(`leagues/${league.id}/members`, {
        method: 'POST',
        body: JSON.stringify({ ...change, targetUserId: member.userId }),
      });
      const inviteCode: unknown = response?.data?.inviteCode;
      setFeedback({
        kind: 'status',
        message:
          typeof inviteCode === 'string'
            ? `${successMessage} ${newInviteCodeMessage(inviteCode)}`
            : successMessage,
      });
      router.refresh();
    } catch (error) {
      setFeedback({
        kind: 'alert',
        message: error instanceof Error ? error.message : 'That change could not be saved.',
      });
    } finally {
      setPendingUserId(null);
    }
  };

  const removeMember = async (member: CommissionerLeagueMember) => {
    const confirmed = await confirm({
      title: `Remove ${member.teamName}?`,
      description:
        'Their team leaves the league and its draft slot is given to the next team. The invite code changes, so they cannot rejoin with the old one.',
      confirmLabel: 'Remove manager',
      tone: 'danger',
    });
    if (confirmed)
      await runMemberAction(member, { action: 'removeMember' }, `${member.teamName} was removed.`);
  };

  const changeInviteCode = async () => {
    const confirmed = await confirm({
      title: 'Get a new invite code?',
      description:
        'The old code and invite link stop working. Managers already in the league stay in.',
      confirmLabel: 'Get new code',
    });
    if (!confirmed) return;
    setFeedback(null);
    setIsChangingCode(true);
    try {
      const response = await fetchApi(`leagues/${league.id}/invite/rotate`, { method: 'POST' });
      setFeedback({ kind: 'status', message: newInviteCodeMessage(response.data.inviteCode) });
      router.refresh();
    } catch {
      setFeedback({ kind: 'alert', message: 'Invite code not changed. Try again.' });
    } finally {
      setIsChangingCode(false);
    }
  };

  const transferOwnership = async (member: CommissionerLeagueMember) => {
    const confirmed = await confirm({
      title: `Make ${member.teamName} the owner?`,
      description: 'You stay in the league as a manager and lose commissioner tools.',
      confirmLabel: 'Transfer ownership',
    });
    if (confirmed) {
      await runMemberAction(
        member,
        { action: 'transferOwnership' },
        `${member.teamName} now owns ${league.name}.`
      );
    }
  };

  const toggleCoCommissioner = async (member: CommissionerLeagueMember) => {
    const making = !member.isCoCommissioner;
    const confirmed = await confirm({
      title: making
        ? `Make ${member.teamName} a co-commissioner?`
        : `Remove ${member.teamName} as co-commissioner?`,
      description: making
        ? 'They can run the draft, set the competition rules and fixtures, fix rosters including yours, review trades, and remove chat messages and posts. Only you can remove managers, change the owner or start the next season.'
        : 'They stay in the league as a manager and lose the commissioner tools. You can make them a co-commissioner again.',
      confirmLabel: making ? 'Make co-commissioner' : 'Remove co-commissioner',
    });
    if (!confirmed) return;
    await runMemberAction(
      member,
      { action: 'updateMember', updates: { role: making ? 'admin' : 'member' } },
      making
        ? `${member.teamName} is now a co-commissioner.`
        : `${member.teamName} is no longer a co-commissioner.`
    );
  };

  const startNextSeason = async (nextSeason: CommissionerNextSeason) => {
    const confirmed = await confirm({
      title: `Start the ${nextSeason.year} season?`,
      description:
        "Every roster is cleared and you set up a new draft. If your league keeps players, managers pick their keepers in the Draft tab first. Chat and boards start empty, but anyone who is muted stays muted. Managers, settings and last season's results are kept. This cannot be undone.",
      confirmLabel: `Start ${nextSeason.year} season`,
      tone: 'danger',
    });
    if (!confirmed) return;
    setFeedback(null);
    setIsStartingSeason(true);
    try {
      await fetchApi(`leagues/${league.id}/seasons`, {
        method: 'POST',
        body: JSON.stringify({ fromSeasonId: nextSeason.fromSeasonId }),
      });
      router.push(`/leagues/${league.id}?tab=draft`);
    } catch (error) {
      setFeedback({
        kind: 'alert',
        message: error instanceof Error ? error.message : 'The next season could not be started.',
      });
    } finally {
      setIsStartingSeason(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-semibold text-muted-foreground">Commissioner</p>
          <h1 className="heading-page text-foreground break-words">{league.name}</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {league.members.length} of {league.maxTeams} teams
            {league.joinStatus === 'open' ? (
              <>
                {' · '}Invite code{' '}
                <span className="font-mono font-semibold text-foreground">{league.inviteCode}</span>
              </>
            ) : null}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {league.joinStatus === 'open'
              ? INVITE_ACCESS_SUMMARY
              : INVITE_CLOSED_REASONS[league.joinStatus]}
          </p>
          {league.joinStatus === 'open' ? (
            <button
              type="button"
              disabled={isChangingCode || pendingUserId !== null}
              onClick={() => void changeInviteCode()}
              className={cn(buttonStyles({ size: 'sm' }), 'mt-2 min-h-11')}
            >
              {isChangingCode ? 'Changing code' : 'New invite code'}
            </button>
          ) : null}
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          {leagues.length > 1 ? (
            <label className="block text-sm font-semibold text-foreground">
              League
              <select
                value={league.id}
                onChange={(event) => router.push(`/commissioner?league=${event.target.value}`)}
                className={cn(fieldStyles(), 'mt-1 block sm:w-56')}
              >
                {leagues.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {league.joinStatus === 'open' ? (
            <ShareButton
              title={`Join ${league.name} on Statly`}
              text={`Join ${league.name} on Statly with invite code ${league.inviteCode}.`}
              url={leagueJoinUrl(league.inviteCode)}
              label="Share invite"
              // Stacked on a phone, every action is full width (Apple, Lockups: same size in a group).
              className="max-sm:items-stretch"
            />
          ) : null}
          <Link
            href={`/leagues/${league.id}?tab=league-settings`}
            className={buttonStyles({ variant: 'primary' })}
          >
            League settings
          </Link>
        </div>
      </header>

      {/* Both live regions stay mounted so screen readers announce each outcome when it arrives. */}
      <p
        ref={statusRef}
        role="status"
        tabIndex={-1}
        className={
          feedback?.kind === 'status'
            ? `outline-none p-3 text-sm font-medium ${alertStyles({ tone: 'success' })}`
            : 'sr-only'
        }
      >
        {feedback?.kind === 'status' ? feedback.message : ''}
      </p>
      <p
        ref={alertRef}
        role="alert"
        tabIndex={-1}
        className={
          feedback?.kind === 'alert'
            ? `outline-none p-3 text-sm font-medium ${alertStyles({ tone: 'error' })}`
            : 'sr-only'
        }
      >
        {feedback?.kind === 'alert' ? feedback.message : ''}
      </p>

      {league.nextSeason ? (
        <section
          aria-labelledby="commissioner-next-season-heading"
          className="flex flex-col gap-3 border border-border bg-background px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <div>
            <h2 id="commissioner-next-season-heading" className="heading-card text-foreground">
              {league.nextSeason.year} season
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {league.nextSeason.availableFrom
                ? `You can start it from ${dateFormatter.format(new Date(league.nextSeason.availableFrom))}. Until then, AFL stats for the last regular round can still be corrected.`
                : 'This season is finished. Keep the same managers and settings, and draft new teams.'}
            </p>
          </div>
          {league.nextSeason.availableFrom ? null : (
            <button
              type="button"
              disabled={isStartingSeason}
              onClick={() => league.nextSeason && void startNextSeason(league.nextSeason)}
              className={buttonStyles({ variant: 'primary' })}
            >
              {isStartingSeason ? 'Starting…' : 'Start next season'}
            </button>
          )}
        </section>
      ) : null}

      <section
        aria-labelledby="commissioner-members-heading"
        className="border border-border bg-background"
      >
        <div className="border-b border-border px-4 py-3">
          <h2 id="commissioner-members-heading" className="heading-card text-foreground">
            Managers
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {league.memberRemovalOpen
              ? 'You can remove managers until the draft starts or the season is published.'
              : league.memberRemovalClosedReason}
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className={tableStyles.table}>
            <thead>
              <tr className={tableStyles.headRow}>
                <th scope="col" className={tableStyles.th}>
                  Team
                </th>
                <th scope="col" className={cn(tableStyles.th, 'hidden sm:table-cell')}>
                  Joined
                </th>
                <th scope="col" className={cn(tableStyles.th, 'text-right')}>
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {league.members.map((member) => (
                <tr key={member.userId} className={tableStyles.row}>
                  <th scope="row" className={cn(tableStyles.td, 'font-normal')}>
                    <span className="block font-semibold text-foreground">{member.teamName}</span>
                    <span className="block text-muted-foreground">
                      {member.managerName ?? 'Manager'}
                      {member.isOwner ? ' · Owner' : null}
                      {member.isCoCommissioner && !member.isOwner ? ' · Co-commissioner' : null}
                    </span>
                  </th>
                  <td className={cn(tableStyles.td, 'hidden text-muted-foreground sm:table-cell')}>
                    {dateFormatter.format(new Date(member.joinedAt))}
                  </td>
                  <td className={tableStyles.td}>
                    {member.isOwner ? null : (
                      <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:justify-end">
                        <button
                          type="button"
                          disabled={pendingUserId !== null}
                          onClick={() => void transferOwnership(member)}
                          aria-label={`Make owner: ${member.teamName}`}
                          className={cn(buttonStyles({ size: 'sm' }), 'min-h-11 px-3 text-xs')}
                        >
                          Make owner
                        </button>
                        <button
                          type="button"
                          disabled={pendingUserId !== null}
                          onClick={() => void toggleCoCommissioner(member)}
                          aria-label={
                            member.isCoCommissioner
                              ? `Remove co-commissioner: ${member.teamName}`
                              : `Make co-commissioner: ${member.teamName}`
                          }
                          className={cn(buttonStyles({ size: 'sm' }), 'min-h-11 px-3 text-xs')}
                        >
                          {member.isCoCommissioner
                            ? 'Remove co-commissioner'
                            : 'Make co-commissioner'}
                        </button>
                        {league.memberRemovalOpen ? (
                          <button
                            type="button"
                            disabled={pendingUserId !== null}
                            onClick={() => void removeMember(member)}
                            aria-label={`Remove ${member.teamName}`}
                            className={cn(buttonStyles({ size: 'sm' }), 'min-h-11 px-3 text-xs')}
                          >
                            Remove
                          </button>
                        ) : null}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {dialog}
    </div>
  );
}
