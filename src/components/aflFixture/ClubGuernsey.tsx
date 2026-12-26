import type { ReactElement } from 'react';

import { GuernseyIcon } from '@/components/league/myteam/FieldArt';
import { guernseyFor } from '@/lib/clubGuernseys';
import { cn } from '@/lib/utils';

/** A club's drawn guernsey beside its name in the scores (style guide, "Exceptions"). Give it a width. */
export function ClubGuernsey({
  club,
  className,
}: {
  readonly club: string;
  readonly className: string;
}): ReactElement {
  return (
    <span aria-hidden="true" data-illustration="" className={cn('flex-none', className)}>
      <GuernseyIcon guernsey={guernseyFor(club)} className="block h-auto w-full" />
    </span>
  );
}
