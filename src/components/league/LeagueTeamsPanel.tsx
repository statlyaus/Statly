'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { League, LeagueMember, MigrationSlotSummary } from '@/types/leagues';
import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import { REQUEST_FAILED_MESSAGE } from '@/lib/api';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import { copyText } from '@/lib/copyText';
import { leagueJoinUrl } from '@/lib/statlyOrigins';
import {
  badgeStyles,
  buttonStyles,
  focusOutline,
  tableStyles,
  textLinkStyles,
} from '@/components/ui/controlStyles';
import { TeamMark } from '@/components/scores/MatchupScore';
import { Spinner } from '@/components/ui/Spinner';
import { teamSymbolFramingOf } from '@/lib/teamSymbol';
import { cn } from '@/lib/utils';
import {
  formatLeagueMemberJoinedAt,
  getLeagueMemberRoleLabel,
  isRecord,
} from './leagueTabPanelUtils';
import { LeagueTeamsPhoneList } from './LeagueTeamsPhoneList';

type TeamActionMessage = {
  type: 'success' | 'error';
  text: string;
};

interface LeagueTeamsPanelProps {
  league: League;
  members: LeagueMember[];
  currentUserId?: string;
  onMembersChange?: (members: LeagueMember[]) => void;
}

export function LeagueTeamsPanel({
  league,
  members,
  currentUserId,
  onMembersChange,
}: LeagueTeamsPanelProps) {
  const router = useRouter();
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const [teamActionMessage, setTeamActionMessage] = useState<TeamActionMessage | null>(null);
  const [removingUserId, setRemovingUserId] = useState<string | null>(null);
  const [unclaimedSlots, setUnclaimedSlots] = useState<MigrationSlotSummary[]>([]);
  const [removingSlotId, setRemovingSlotId] = useState<string | null>(null);
  const [copiedSlotId, setCopiedSlotId] = useState<string | null>(null);

  const canRemoveTeams = Boolean(currentUserId) && currentUserId === league.ownerId;
  const canRemoveMember = (member: LeagueMember) =>
    canRemoveTeams && league.memberRemovalOpen === true && member.userId !== league.ownerId;
  const isPreseason = !league.status || league.status === 'preseason';

  useEffect(() => {
    if (!currentUserId || !isPreseason) {
      setUnclaimedSlots([]);
      return;
    }
    let cancelled = false;
    async function loadSlots() {
      try {
        const response = await authenticatedFetch(
          `/api/leagues/${encodeURIComponent(league.id)}/migration-slots`,
          {},
          currentUserId
        );
        if (!response || !response.ok) {
          if (!cancelled) setUnclaimedSlots([]);
          return;
        }
        const payload = (await response.json().catch(() => null)) as {
          success?: boolean;
          data?: { slots?: MigrationSlotSummary[] };
        } | null;
        const slots =
          payload?.success && Array.isArray(payload.data?.slots)
            ? payload.data.slots.filter((slot) => slot.status === 'UNCLAIMED')
            : [];
        if (!cancelled) setUnclaimedSlots(slots);
      } catch {
        if (!cancelled) setUnclaimedSlots([]);
      }
    }
    void loadSlots();
    return () => {
      cancelled = true;
    };
  }, [league.id, currentUserId, members.length, isPreseason]);

  const handleCopySlotClaimLink = async (slot: MigrationSlotSummary) => {
    if (!league.code) return;
    const claimUrl = `${leagueJoinUrl(league.code)}&slot=${encodeURIComponent(slot.id)}&team=${encodeURIComponent(slot.teamName)}`;
    const copied = await copyText(claimUrl);
    if (copied) {
      setCopiedSlotId(slot.id);
      setTeamActionMessage(null);
    } else {
      setCopiedSlotId(null);
      setTeamActionMessage({
        type: 'error',
        text: `Copy failed. Share this link: ${claimUrl}`,
      });
    }
  };

  const handleRemoveSlot = async (slot: MigrationSlotSummary) => {
    if (!canRemoveTeams) return;
    try {
      setRemovingSlotId(slot.id);
      setTeamActionMessage(null);
      const response = await authenticatedFetch(
        `/api/leagues/${encodeURIComponent(league.id)}/migration-slots/${encodeURIComponent(slot.id)}`,
        { method: 'DELETE' },
        currentUserId
      );
      const payload = (await response.json().catch(() => null)) as unknown;
      if (!response.ok || !isRecord(payload) || payload.success !== true) {
        const message =
          isRecord(payload) && typeof payload.error === 'string'
            ? payload.error
            : REQUEST_FAILED_MESSAGE;
        throw new Error(message);
      }
      setUnclaimedSlots((prev) => prev.filter((item) => item.id !== slot.id));
      // The overview's invite message counts the teams still to be claimed.
      router.refresh?.();
      setTeamActionMessage({
        type: 'success',
        text: `${slot.teamName} removed. Its spot is open to anyone with the invite link.`,
      });
    } catch (error) {
      setTeamActionMessage({
        type: 'error',
        text: error instanceof Error ? error.message : REQUEST_FAILED_MESSAGE,
      });
    } finally {
      setRemovingSlotId(null);
    }
  };

  const handleRemoveMember = async (member: LeagueMember) => {
    if (!canRemoveMember(member)) return;
    const teamLabel = member.teamName || 'this team';
    const confirmed = await confirm({
      title: `Remove ${teamLabel}?`,
      description:
        'This removes the manager from the league, frees their spot and changes the invite code. This cannot be undone.',
      confirmLabel: 'Remove manager',
      tone: 'danger',
    });
    if (!confirmed) return;

    try {
      setRemovingUserId(member.userId);
      setTeamActionMessage(null);
      const response = await authenticatedFetch(
        `/api/leagues/${league.id}/members`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'removeMember',
            targetUserId: member.userId,
          }),
        },
        currentUserId
      );
      const payload = (await response.json()) as unknown;

      if (!response.ok || !isRecord(payload) || payload.success !== true) {
        const message =
          isRecord(payload) && typeof payload.error === 'string'
            ? payload.error
            : REQUEST_FAILED_MESSAGE;
        throw new Error(message);
      }

      const nextMembers = members.filter((candidate) => candidate.userId !== member.userId);
      setCopiedSlotId(null);
      onMembersChange?.(nextMembers);
      // The removal also changed the invite code, which other tabs show.
      router.refresh?.();
      const inviteCode = isRecord(payload.data) ? payload.data.inviteCode : null;
      setTeamActionMessage({
        type: 'success',
        text:
          typeof inviteCode === 'string'
            ? `${member.teamName} removed. The new invite code is ${inviteCode}. The old code and link no longer work.`
            : `${member.teamName} removed. The old invite code and link no longer work.`,
      });
    } catch (error) {
      setTeamActionMessage({
        type: 'error',
        text: error instanceof Error ? error.message : 'Failed to remove team.',
      });
    } finally {
      setRemovingUserId(null);
    }
  };

  return (
    <section className="space-y-5 max-md:space-y-3">
      <div className="flex flex-col gap-4 max-md:gap-1 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.18em] text-muted-foreground max-md:hidden">
            Team registry
          </p>
          <h2 id="league-teams-heading" className="heading-section text-foreground md:mt-1">
            League Teams
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground max-md:hidden">
            Active ownership and team access for {league.name}. Commissioner actions are available
            only where the team can be managed.
          </p>
        </div>
        <div className="grid grid-cols-3 overflow-hidden rounded-lg border border-border bg-muted max-md:flex max-md:flex-wrap max-md:gap-x-4 max-md:rounded-none max-md:border-0 max-md:bg-transparent">
          <div className="border-r border-border px-4 py-3 max-md:flex max-md:items-baseline max-md:gap-1 max-md:border-r-0 max-md:p-0">
            <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-muted-foreground max-md:text-sm max-md:font-normal max-md:normal-case max-md:tracking-normal">
              Active
            </p>
            <p className="mt-1 text-xl font-semibold text-foreground max-md:mt-0 max-md:text-sm">
              {members.length}
            </p>
          </div>
          <div className="border-r border-border px-4 py-3 max-md:flex max-md:items-baseline max-md:gap-1 max-md:border-r-0 max-md:p-0">
            <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-muted-foreground max-md:text-sm max-md:font-normal max-md:normal-case max-md:tracking-normal">
              Capacity
            </p>
            <p className="mt-1 text-xl font-semibold text-foreground max-md:mt-0 max-md:text-sm">
              {league.maxTeams}
            </p>
          </div>
          <div className="px-4 py-3 max-md:flex max-md:items-baseline max-md:gap-1 max-md:p-0">
            <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-muted-foreground max-md:text-sm max-md:font-normal max-md:normal-case max-md:tracking-normal">
              Open
            </p>
            <p className="mt-1 text-xl font-semibold text-foreground max-md:mt-0 max-md:text-sm">
              {Math.max(league.maxTeams - members.length - unclaimedSlots.length, 0)}
            </p>
          </div>
        </div>
      </div>
      {teamActionMessage && (
        <div
          role={teamActionMessage.type === 'error' ? 'alert' : 'status'}
          className={`rounded-lg border px-3 py-2 text-sm ${
            teamActionMessage.type === 'error'
              ? 'border-destructive-text/30 bg-destructive-soft text-destructive-text'
              : 'border-success/30 bg-success-soft text-success'
          }`}
        >
          {teamActionMessage.text}
        </div>
      )}
      <LeagueTeamsPhoneList
        league={league}
        members={members}
        currentUserId={currentUserId}
        labelledBy="league-teams-heading"
        canRemove={canRemoveMember}
        removingUserId={removingUserId}
        onRemove={(member) => void handleRemoveMember(member)}
      />
      <div
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- A wide table needs a keyboard-scroll target.
        tabIndex={0}
        role="region"
        aria-label="League teams"
        className={cn(tableStyles.frame, focusOutline, 'max-md:hidden')}
      >
        {/* Actions is wide enough for "Removing…" and its spinner, so it never runs into Joined. */}
        <table className={cn(tableStyles.table, 'min-w-[48rem] table-fixed')}>
          <colgroup>
            <col className="w-[30%]" />
            <col className="w-[14%]" />
            <col className="w-[16%]" />
            <col className="w-[16%]" />
            <col className="w-40" />
          </colgroup>
          <thead>
            <tr className={tableStyles.headRow}>
              <th scope="col" className={cn(tableStyles.th, 'sticky left-0 z-10 bg-muted')}>
                Team
              </th>
              <th scope="col" className={tableStyles.th}>
                Access
              </th>
              <th scope="col" className={tableStyles.th}>
                Status
              </th>
              <th scope="col" className={tableStyles.th}>
                Joined
              </th>
              <th scope="col" className={cn(tableStyles.th, 'text-right')}>
                Actions
              </th>
            </tr>
          </thead>
          <tbody>
            {members.map((member) => {
              const roleLabel = getLeagueMemberRoleLabel(member, league);
              const isYou = Boolean(currentUserId) && member.userId === currentUserId;
              const rowBg = isYou ? 'ground-sun' : 'bg-card';

              return (
                <tr key={member.id} className={cn(tableStyles.row, rowBg)}>
                  <td
                    className={cn(
                      tableStyles.td,
                      'sticky left-0 z-[1] shadow-[1px_0_0_0_var(--border)]',
                      rowBg
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <TeamMark
                        teamName={member.teamName}
                        logoUrl={member.teamLogoUrl ?? null}
                        logoFraming={teamSymbolFramingOf(member)}
                      />
                      <div className="min-w-0">
                        <p className="break-words text-sm font-semibold text-foreground">
                          {member.isActive !== false ? (
                            <Link
                              href={`/leagues/${encodeURIComponent(league.id)}/teams/${encodeURIComponent(member.id)}`}
                              className={textLinkStyles}
                            >
                              {member.teamName || 'Unnamed team'}
                            </Link>
                          ) : (
                            member.teamName || 'Unnamed team'
                          )}
                          {isYou ? <span className="sr-only"> (your team)</span> : null}
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {member.managerName || 'Coach'}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className={tableStyles.td}>
                    <span className="inline-flex h-7 items-center rounded-cut border border-border bg-muted px-3 text-xs font-semibold text-foreground">
                      {roleLabel}
                    </span>
                  </td>
                  <td className={tableStyles.td}>
                    <span className="inline-flex items-center gap-2 text-sm font-medium text-foreground">
                      <span
                        className={`size-2 rounded-full ${
                          member.isActive ? 'bg-success' : 'bg-muted-foreground'
                        }`}
                      />
                      {member.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className={cn(tableStyles.td, 'text-muted-foreground')}>
                    {formatLeagueMemberJoinedAt(member.joinedAt)}
                  </td>
                  <td className={tableStyles.td}>
                    <div className="flex justify-end">
                      {canRemoveMember(member) ? (
                        <button
                          type="button"
                          onClick={() => void handleRemoveMember(member)}
                          disabled={removingUserId === member.userId}
                          aria-label={`Remove ${member.teamName}`}
                          className={buttonStyles({ variant: 'outline', size: 'sm' })}
                        >
                          {removingUserId === member.userId ? (
                            <>
                              <Spinner size="sm" inherit />
                              Removing…
                            </>
                          ) : (
                            'Remove'
                          )}
                        </button>
                      ) : (
                        <span className="text-xs font-medium text-muted-foreground">-</span>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {isPreseason && unclaimedSlots.length > 0 && (
        <div className="space-y-3 border border-border bg-card p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h3 className="heading-card text-foreground">
                Teams waiting to be claimed ({unclaimedSlots.length})
              </h3>
              <p className="mt-1 text-xs text-muted-foreground">
                Each one holds a spot in the league until its manager joins with your invite link.
              </p>
            </div>
          </div>
          <ul className="divide-y divide-border text-sm">
            {unclaimedSlots.map((slot) => (
              <li
                key={slot.id}
                className="flex flex-wrap items-center justify-between gap-3 py-2.5"
              >
                <div className="min-w-0">
                  <p className="break-words text-sm font-semibold text-foreground">
                    {slot.teamName}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {slot.placeholderCoach ? `Coach: ${slot.placeholderCoach}` : 'No coach named'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {slot.legacyBadge === 'REIGNING_PREMIER' && (
                    <span className={badgeStyles({ tone: 'neutral', size: 'xs' })}>
                      Reigning premier
                    </span>
                  )}
                  {slot.legacyBadge === 'WOODEN_SPOON' && (
                    <span className={badgeStyles({ tone: 'neutral', size: 'xs' })}>
                      Wooden spoon
                    </span>
                  )}
                  {league.code && league.joinStatus === 'open' && (
                    <button
                      type="button"
                      aria-label={
                        copiedSlotId === slot.id
                          ? `Claim link copied for ${slot.teamName}`
                          : `Copy claim link for ${slot.teamName}`
                      }
                      onClick={() => void handleCopySlotClaimLink(slot)}
                      className={buttonStyles({ variant: 'outline', size: 'sm' })}
                    >
                      {copiedSlotId === slot.id ? 'Claim link copied' : 'Copy claim link'}
                    </button>
                  )}
                  {canRemoveTeams && (
                    <button
                      type="button"
                      disabled={removingSlotId === slot.id}
                      aria-label={`Remove ${slot.teamName}`}
                      onClick={() => void handleRemoveSlot(slot)}
                      className={cn(buttonStyles({ variant: 'outline', size: 'sm' }))}
                    >
                      {removingSlotId === slot.id ? 'Removing' : 'Remove team'}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
      {confirmDialog}
    </section>
  );
}
