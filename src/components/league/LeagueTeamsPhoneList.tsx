import Link from 'next/link';

import { TeamMark } from '@/components/scores/MatchupScore';
import { Spinner } from '@/components/ui/Spinner';
import { buttonStyles, textLinkStyles } from '@/components/ui/controlStyles';
import { teamSymbolFramingOf } from '@/lib/teamSymbol';
import { cn } from '@/lib/utils';
import type { League, LeagueMember } from '@/types/leagues';

import { formatLeagueMemberJoinedAt, getLeagueMemberRoleLabel } from './leagueTabPanelUtils';

/** The league's teams on a phone: one row each, with the commissioner's action in the row. */
export function LeagueTeamsPhoneList({
  league,
  members,
  currentUserId,
  labelledBy,
  canRemove,
  removingUserId,
  onRemove,
}: {
  league: League;
  members: readonly LeagueMember[];
  currentUserId?: string;
  labelledBy: string;
  canRemove: (member: LeagueMember) => boolean;
  removingUserId: string | null;
  onRemove: (member: LeagueMember) => void;
}) {
  return (
    <ul
      aria-labelledby={labelledBy}
      className="divide-y divide-border border border-border bg-card md:hidden"
    >
      {members.map((member) => {
        const isYou = Boolean(currentUserId) && member.userId === currentUserId;
        const teamName = member.teamName || 'Unnamed team';
        const removing = removingUserId === member.userId;
        return (
          <li
            key={member.id}
            className={cn('flex items-center gap-3 px-3 py-2', isYou && 'ground-sun')}
          >
            <TeamMark
              teamName={member.teamName}
              logoUrl={member.teamLogoUrl ?? null}
              logoFraming={teamSymbolFramingOf(member)}
            />
            <div className="min-w-0 flex-1">
              <p className="break-words text-sm font-semibold text-foreground">
                {member.isActive !== false ? (
                  // The padding makes the link 44px tall without pushing the lines apart.
                  <Link
                    href={`/leagues/${encodeURIComponent(league.id)}/teams/${encodeURIComponent(member.id)}`}
                    className={cn(textLinkStyles, '-my-3 inline-block max-w-full py-3')}
                  >
                    {teamName}
                  </Link>
                ) : (
                  teamName
                )}
                {isYou ? <span className="sr-only"> (your team)</span> : null}
              </p>
              <p className="break-words text-xs text-muted-foreground">
                {member.managerName || 'Coach'} · {getLeagueMemberRoleLabel(member, league)}
              </p>
              <p className="text-xs text-muted-foreground">
                {member.isActive ? null : 'Inactive · '}Joined{' '}
                {formatLeagueMemberJoinedAt(member.joinedAt)}
              </p>
            </div>
            {canRemove(member) ? (
              <button
                type="button"
                onClick={() => onRemove(member)}
                disabled={removing}
                aria-label={`Remove ${member.teamName}`}
                className={cn(buttonStyles({ variant: 'outline' }), 'shrink-0 px-3')}
              >
                {removing ? (
                  <>
                    <Spinner size="sm" inherit />
                    Removing…
                  </>
                ) : (
                  'Remove'
                )}
              </button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
