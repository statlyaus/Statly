import type { ReactElement } from 'react';

import { disclosureSummary } from '@/components/ui/Disclosure';
import { cn } from '@/lib/utils';

import { roundLabel } from '../tippingFormat';
import type { PlayableGauntlet } from './gauntletCopy';
import { card, heading } from './gauntletStyles';

function RuleList({ rules }: { readonly rules: readonly string[] }): ReactElement {
  return (
    <ul className="mt-4 list-disc space-y-2 pl-5 font-sans text-sm leading-relaxed text-foreground">
      {rules.map((rule) => (
        <li key={rule}>{rule}</li>
      ))}
    </ul>
  );
}

/** Beside the entry pick the main rules are open; everywhere else they are one closed card. */
export function GauntletRules({
  view,
  open = false,
}: {
  readonly view: PlayableGauntlet;
  readonly open?: boolean;
}): ReactElement {
  const first = roundLabel(view.firstRound);
  const main = [
    `Pick one club to win each round, starting in ${first}. Entries close when the first ${first} match starts.`,
    'Win or draw and you stay in. Lose, or miss a pick, and you are out.',
    'You can use each club once.',
    'The last player in wins. If everyone left goes out in the same round, the highest margin wins.',
    'Your margin adds up the winning margins of the clubs you picked.',
  ];
  const more = [
    'You can change your pick until that match starts.',
    'Other players’ picks stay hidden until their match starts.',
    `If you use all ${view.clubsTotal} clubs, you get them all back.`,
    'If none of the clubs you have left plays in a round, you stay in.',
    'If a match is abandoned, you stay in and get the club back. It adds nothing to your margin.',
    'If your match moves to another round, pick again. If it is too late to pick, you stay in.',
    'If two players finish level on margin, they share the win.',
    'If more than one player is still in after the last home and away round, the highest margin wins.',
    'Opening Round and finals do not count.',
  ];

  if (open) {
    return (
      <section aria-labelledby="gauntlet-rules-heading" className={card}>
        <h2 id="gauntlet-rules-heading" className={heading}>
          How it works
        </h2>
        <RuleList rules={main} />
        <details className="mt-4">
          <summary className={cn(disclosureSummary, 'font-display text-sm font-bold')}>
            More rules
          </summary>
          <RuleList rules={more} />
        </details>
      </section>
    );
  }
  return (
    <details className={cn(card, 'md:py-4')}>
      <summary className={cn(disclosureSummary, 'font-display text-base font-extrabold')}>
        Gauntlet rules
      </summary>
      <RuleList rules={[...main, ...more]} />
    </details>
  );
}
