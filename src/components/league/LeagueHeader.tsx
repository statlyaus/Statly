import { LeagueNotificationBell } from '@/components/league/social/LeagueNotificationBell';
import { TeamMark } from '@/components/scores/MatchupScore';
import type { League, LeagueMember } from '@/types/leagues';
import { teamSymbolFramingOf } from '@/lib/teamSymbol';
import { cn } from '@/lib/utils';

interface LeagueHeaderProps {
  league: League;
  members: LeagueMember[];
  currentUserId?: string;
}

/** League identity shown above the section tabs on every league tab. */
export function LeagueHeader({
  league,
  members,
  currentUserId,
}: LeagueHeaderProps): React.JSX.Element {
  const activeMembers = members.filter((member) => member.isActive !== false);
  const viewer = currentUserId
    ? activeMembers.find((member) => member.userId === currentUserId)
    : undefined;
  const isCommissioner =
    viewer !== undefined &&
    (viewer.role === 'owner' ||
      viewer.userId === league.ownerId ||
      viewer.isCoCommissioner === true);
  const meta = [
    league.type === 'private' ? 'Private' : 'Public',
    `${activeMembers.length} of ${league.maxTeams} teams`,
  ];

  return (
    <header className="flex items-center justify-between gap-3 md:items-end">
      <div className="min-w-0">
        <h1 className="heading-card break-words text-foreground md:heading-page">{league.name}</h1>
        {viewer ? (
          <p className="text-sm text-muted-foreground md:hidden">
            {isCommissioner ? `${viewer.teamName} · Commissioner` : viewer.teamName}
          </p>
        ) : null}
        <p className={cn('mt-0.5 text-sm text-muted-foreground', viewer && 'max-md:hidden')}>
          {meta.join(' · ')}
        </p>
      </div>
      {viewer ? (
        <div className="hidden min-w-0 items-center gap-2.5 md:flex">
          <TeamMark
            teamName={viewer.teamName}
            logoUrl={viewer.teamLogoUrl ?? null}
            logoFraming={teamSymbolFramingOf(viewer)}
          />
          <div className="min-w-0">
            <p className="break-words text-sm font-semibold text-foreground">{viewer.teamName}</p>
            <p className="text-xs text-muted-foreground">
              {isCommissioner ? 'Your team · Commissioner' : 'Your team'}
            </p>
          </div>
          <LeagueNotificationBell
            key={`${league.id}:${viewer.userId}`}
            leagueId={league.id}
            currentUserId={viewer.userId}
          />
        </div>
      ) : null}
    </header>
  );
}
