import { badgeStyles } from '@/components/ui/controlStyles';
import type { DraftPickTrainState } from '@/lib/mappers/draftUiMappers';

/** The next few picks, one line each: the phone's form of the pick train. */
export function DraftComingUp({ state }: { state: DraftPickTrainState }): React.JSX.Element | null {
  const slots = state.slots.filter((slot) => slot.status !== 'completed');
  if (slots.length === 0) return null;

  return (
    <section aria-labelledby="draft-coming-up" className="border-b border-border px-4 py-3">
      <h2 id="draft-coming-up" className="text-sm font-semibold">
        Coming up
      </h2>
      <ol className="mt-1 divide-y divide-border">
        {slots.map((slot) => (
          <li key={slot.overall} className="flex min-h-9 items-center gap-3 py-1 text-sm">
            <span className="w-6 shrink-0 text-right tabular-nums text-muted-foreground">
              <span className="sr-only">Pick </span>
              {slot.overall}
            </span>
            <span className="min-w-0 flex-1 break-words">
              {slot.teamName || slot.displayName}
              {slot.tradedFromName ? (
                <span className="ml-1 text-xs text-muted-foreground">
                  (via {slot.tradedFromName})
                </span>
              ) : null}
            </span>
            {slot.isUserPick || slot.status === 'current' ? (
              <span className={badgeStyles({ tone: 'brand', size: 'xs', caps: false })}>
                {slot.status === 'current' ? 'On the clock' : 'You'}
              </span>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}
