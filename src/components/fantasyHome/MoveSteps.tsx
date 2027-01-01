import { CATEGORY_PRESETS } from '@/lib/leagues/categoryPresets';
import { buildGroupChatPitch } from '@/lib/leagues/migrationImport';
import { leagueJoinUrl } from '@/lib/statlyOrigins';

const STEPS = [
  ['Paste your teams', 'From the ladder page or a spreadsheet, one team to a line.'],
  ['Send one invite link', 'Each coach opens it and claims their own team. No emails to collect.'],
  [
    'Add last season’s squads',
    'Set keepers per team when you create the league, then paste the squads on the Draft tab.',
  ],
] as const;

const STANDARD = CATEGORY_PRESETS[0]!;
const SAMPLE_CODE = 'FOOTY27';

/** The three steps, beside the message a new league really gives its commissioner to send. */
export function MoveSteps({ teamCount }: { readonly teamCount: number }) {
  const message = buildGroupChatPitch({
    leagueName: 'our league',
    inviteUrl: leagueJoinUrl(SAMPLE_CODE),
    inviteCode: SAMPLE_CODE,
    presetName: STANDARD.name,
    categoryCount: STANDARD.categories.length,
    scoringMode: 'H2H_EACH_CATEGORY',
    // The commissioner already has theirs.
    unclaimedCount: teamCount - 1,
  });

  return (
    <div className="mt-6 grid gap-8 lg:grid-cols-2 lg:gap-14">
      <ol>
        {STEPS.map(([title, body], index) => (
          <li key={title} className="flex gap-5 border-t-2 border-foreground py-5">
            <span className="w-8 shrink-0 font-display text-5xl font-black leading-none text-primary tabular-nums">
              {index + 1}
            </span>
            <div>
              <h3 className="heading-card">{title}</h3>
              <p className="mt-1 text-base leading-relaxed text-muted-foreground">{body}</p>
            </div>
          </li>
        ))}
      </ol>
      <figure className="ground-stone flex flex-col justify-center p-5 sm:p-8">
        <blockquote className="ground-cobalt ml-auto max-w-md whitespace-pre-line rounded-cut p-4 text-base leading-relaxed wrap-anywhere">
          {message}
        </blockquote>
        <figcaption className="mt-3 text-right text-sm text-muted-foreground">
          The message Statly writes for your group chat
        </figcaption>
      </figure>
    </div>
  );
}
