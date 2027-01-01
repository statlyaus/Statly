const STEPS = [
  {
    title: 'Paste your ladder',
    body: 'Statly keeps your team names, coaches and last season’s finishing order. Older results stay on Ultimate Footy.',
  },
  {
    title: 'Send the invite link',
    body: 'One link for the whole league. Each coach opens it and claims their own team.',
  },
  {
    title: 'Paste last season’s squads',
    body: 'Keeper leagues only. Do it on the Draft tab once your coaches have claimed their teams.',
  },
] as const;

/** What the commissioner does, and what each step brings over. */
export function MoveSteps() {
  return (
    <ol>
      {STEPS.map(({ title, body }, index) => (
        <li
          key={title}
          className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-2 border-t border-input py-4 first:border-t-2 first:border-foreground"
        >
          <span className="heading-card tabular-nums" aria-hidden="true">
            {index + 1}
          </span>
          <div>
            <h3 className="heading-card">{title}</h3>
            <p className="mt-1 text-sm leading-relaxed text-pretty text-muted-foreground">{body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
