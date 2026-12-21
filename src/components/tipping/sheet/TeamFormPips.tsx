import type { ReactElement } from 'react';

import { resultTone } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import type { TeamFormPip } from '@/server/tipping/matchIntel';

const PIP_TONE = {
  W: resultTone.win,
  L: resultTone.loss,
  D: resultTone.draw,
} as const;

const PIP_WORD = {
  W: 'Win',
  L: 'Loss',
  D: 'Draw',
} as const;

export function TeamFormPips({
  form,
  club,
}: {
  readonly form: readonly TeamFormPip[];
  readonly club: string;
}): ReactElement | null {
  if (form.length === 0) return null;

  return (
    <span
      className="inline-flex items-center gap-1"
      aria-label={`${club} last ${form.length}: ${form.map((f) => PIP_WORD[f.result]).join(', ')}`}
    >
      {form.map((pip, index) => (
        <span
          key={`${pip.season}-${pip.round}-${index}`}
          title={`${PIP_WORD[pip.result]} v ${pip.opponent} (${pip.margin === 0 ? 'draw' : `by ${pip.margin}`}, ${pip.season} R${pip.round})`}
          className={cn(
            'inline-flex h-5 w-5 items-center justify-center font-display text-[0.6875rem] font-extrabold leading-none',
            PIP_TONE[pip.result]
          )}
        >
          {pip.result}
        </span>
      ))}
    </span>
  );
}
