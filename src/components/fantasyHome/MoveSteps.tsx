import { InviteScene, LadderScene, SquadScene } from '@/components/fantasyHome/MoveSketches';

const STEPS = [
  {
    Scene: LadderScene,
    title: 'Paste your ladder',
    body: 'Your team names come across. Each team waiting for its coach shows where it finished last season. Older results stay behind.',
  },
  {
    Scene: InviteScene,
    title: 'Send the invite link',
    body: 'One link for the whole league. Each coach opens it and claims their own team.',
  },
  {
    Scene: SquadScene,
    title: 'Paste last season’s squads',
    body: 'Keeper leagues only. Set the keepers per team when you create the league, then paste the squads on the Draft tab once your coaches have claimed their teams.',
  },
] as const;

/** What the commissioner does, and what each step brings over. */
export function MoveSteps() {
  return (
    <ol className="grid gap-x-10 gap-y-12 md:grid-cols-3 lg:gap-x-14">
      {STEPS.map(({ Scene, title, body }, index) => (
        <li key={title} className="max-md:max-w-sm">
          <Scene />
          <h3 className="heading-card mt-5">
            <span className="tabular-nums">{index + 1}.</span> {title}
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-pretty text-muted-foreground">{body}</p>
        </li>
      ))}
    </ol>
  );
}
