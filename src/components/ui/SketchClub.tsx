import { SketchJumper } from '@/components/fantasyHome/SketchJumper';
import { getTeamAbbreviation } from '@/lib/teamLogos';

/**
 * A club in the draft rooms and on the league Players page: its hand-drawn jumper beside the club's
 * abbreviation (style guide, "Exceptions").
 */
export function SketchClub({ club }: { club: string }): React.JSX.Element {
  return (
    <span className="inline-flex flex-none items-center gap-1.5">
      <SketchJumper club={club} className="w-5" />
      <abbr title={club} className="no-underline">
        {getTeamAbbreviation(club)}
      </abbr>
    </span>
  );
}
