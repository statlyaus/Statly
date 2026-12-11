import { clubSquareBackground } from '@/lib/clubGuernseys';

import { clubStyle } from './tradePageModel';

/** The 13px diagonal-split club colour square inside an ink edge (style guide, "Club colours"). */
export function ClubSquare({ clubName }: { clubName: string }) {
  return (
    <span
      aria-hidden="true"
      data-club-square=""
      className="size-[13px] flex-none border border-foreground"
      style={{ background: clubSquareBackground(clubName) }}
    />
  );
}

/**
 * A club as its 13px club square beside its abbreviation (style guide, "Club colours"): the only
 * place a club's colour appears. Text is never set on the colour. The full name is read out unless
 * it is already written beside the badge (`named`).
 */
export function ClubBadge({
  clubName,
  size = 'sm',
  named = false,
}: {
  clubName: string;
  size?: 'sm' | 'md';
  named?: boolean;
}) {
  return (
    <span
      className={`inline-flex flex-none items-center gap-1.5 font-display font-extrabold tracking-wide ${
        size === 'md' ? 'text-sm' : 'text-xs'
      }`}
      aria-hidden={named || undefined}
    >
      <ClubSquare clubName={clubName} />
      <span aria-hidden="true">{clubStyle(clubName).abbreviation}</span>
      {named ? null : <span className="sr-only">{clubName}</span>}
    </span>
  );
}
