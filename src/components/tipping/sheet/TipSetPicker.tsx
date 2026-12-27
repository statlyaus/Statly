import type { ReactElement } from 'react';

import { chipStyles } from '@/components/ui/controlStyles';

/** Switches the tip sheet between the usual tips and each comp the tipster tips differently. */
export function TipSetPicker({
  comps,
  selectedId,
  onSelect,
}: {
  readonly comps: readonly { readonly id: string; readonly name: string }[];
  readonly selectedId: string | null;
  readonly onSelect: (compId: string | null) => void;
}): ReactElement | null {
  if (comps.length === 0) return null;
  const selected = comps.find((comp) => comp.id === selectedId);
  return (
    <div className="space-y-2">
      <div role="group" aria-label="Which tips to show" className="flex flex-wrap gap-2">
        {[{ id: null, name: 'Usual tips' }, ...comps].map((set) => (
          <button
            key={set.id ?? 'usual'}
            type="button"
            aria-pressed={set.id === selectedId}
            onClick={() => onSelect(set.id)}
            className={chipStyles({ picked: set.id === selectedId, tone: 'ink' })}
          >
            <span className="max-w-56 truncate">{set.name}</span>
          </button>
        ))}
      </div>
      <p className="font-sans text-sm text-muted-foreground">
        {selected
          ? `These count only in ${selected.name}. A match you don’t change here uses your usual tip.`
          : 'These count in every comp, except where you have picked something different.'}
      </p>
    </div>
  );
}
