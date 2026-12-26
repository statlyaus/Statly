import Image from 'next/image';

import { clubSlug } from '@/components/aflTradeStory/tradesListQuery';
import { getTeamName, isKnownTeam } from '@/lib/teamLogos';

/** A club's painted jumper in /public/brand/jumpers, or null for a name that is no AFL club. */
export const jumperSrc = (clubName: string): string | null =>
  isKnownTeam(clubName) ? `/brand/jumpers/${clubSlug(getTeamName(clubName))}.webp` : null;

/**
 * A club's jumper. It always hangs beside the club's written name, so a screen reader skips it.
 * `sizes` is the width it is shown at, so a phone does not fetch the poster's size for a thumbnail.
 */
export function ClubJumper({
  clubName,
  sizes,
  className = '',
}: {
  clubName: string;
  sizes: string;
  className?: string;
}) {
  const src = jumperSrc(clubName);
  if (src === null) return null;
  return (
    <Image
      src={src}
      alt=""
      width={584}
      height={1058}
      sizes={sizes}
      data-illustration=""
      className={`block h-auto ${className}`}
    />
  );
}
