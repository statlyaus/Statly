import type { ReactElement } from 'react';

import { focusOutline } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

const OPTIONS = [
  { ownTips: false, label: 'Use my usual tips', hint: 'Tip once and it counts here too.' },
  {
    ownTips: true,
    label: 'Pick different tips for this comp',
    hint: 'Starts as a copy of your usual tips. Change only the matches you want.',
  },
] as const;

/** Whether one comp takes the tipster's usual tips or lets them change some for it. */
export function CompTipsChoice({
  name,
  ownTips,
  disabled = false,
  onChange,
}: {
  readonly name: string;
  readonly ownTips: boolean;
  readonly disabled?: boolean;
  readonly onChange: (ownTips: boolean) => void;
}): ReactElement {
  return (
    <fieldset className="space-y-2" disabled={disabled}>
      <legend className="text-sm font-medium text-foreground">Your tips in this comp</legend>
      {OPTIONS.map((option) => (
        <label
          key={option.label}
          className={cn(
            'grid cursor-pointer grid-cols-[auto_1fr] items-start gap-x-3 rounded-cut border bg-card p-3',
            ownTips === option.ownTips ? 'border-foreground' : 'border-border'
          )}
        >
          <input
            type="radio"
            name={name}
            checked={ownTips === option.ownTips}
            onChange={() => onChange(option.ownTips)}
            className={`row-span-2 mt-0.5 size-5 border-border text-brand-bar ${focusOutline}`}
          />
          <span className="font-sans text-sm font-semibold text-foreground">{option.label}</span>
          <span className="col-start-2 font-sans text-sm text-muted-foreground">{option.hint}</span>
        </label>
      ))}
    </fieldset>
  );
}
