import { SketchTeamJumper } from '@/components/fantasyHome/SketchJumper';
import { teamSymbolImageStyle } from '@/lib/teamSymbol';
import { cn } from '@/lib/utils';
import type { ManagerHomeTeam } from '@/server/dashboard/managerHome';

const SIZES = {
  sm: { jumper: 'w-6', picture: 'size-7 rounded' },
  lg: { jumper: 'w-16', picture: 'size-[5.2rem] rounded-cut' },
} as const;

/** The picture a team's coach uploaded, or the jumper its place in the league gives it. */
export function TeamJumper({ team, size }: { team: ManagerHomeTeam; size: keyof typeof SIZES }) {
  const { jumper, picture } = SIZES[size];
  if (!team.logoUrl) return <SketchTeamJumper place={team.jumper} className={jumper} />;
  return (
    <span className={cn('block flex-none overflow-hidden bg-muted', picture)} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={team.logoUrl}
        alt=""
        referrerPolicy="no-referrer"
        style={teamSymbolImageStyle(team.logoFraming)}
        className="size-full object-cover"
      />
    </span>
  );
}
