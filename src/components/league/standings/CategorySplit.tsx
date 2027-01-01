import { cn } from '@/lib/utils';

import type { TeamRoundResult } from './standingsFormat';

/**
 * A matchup's categories as one bar: the first team's wins in cobalt, draws in stone, the other
 * team's wins in ink. The score beside it says the same in numbers.
 */
export function CategorySplit({
  game,
  className,
}: {
  game: Pick<TeamRoundResult, 'categoriesFor' | 'categoriesAgainst' | 'categoriesDrawn'>;
  className?: string;
}): React.JSX.Element {
  const fills = [
    ...Array<string>(game.categoriesFor).fill('bg-[var(--brand-cobalt)]'),
    ...Array<string>(game.categoriesDrawn).fill('bg-[var(--brand-hairline)]'),
    ...Array<string>(game.categoriesAgainst).fill('bg-[var(--brand-ink)]'),
  ];
  return (
    <span aria-hidden="true" className={cn('flex h-1 gap-0.5', className)}>
      {fills.map((fill, index) => (
        <span key={index} className={cn('flex-1', fill)} />
      ))}
    </span>
  );
}
