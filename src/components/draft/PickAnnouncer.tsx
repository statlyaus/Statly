'use client';

import { useEffect, useRef, useState } from 'react';

interface AnnouncedPick {
  overall: number;
  player: { name: string };
  member: { displayName: string };
}

/**
 * Reads each new pick to screen readers once, politely (Apple HIG, Live-viewing apps, read for the
 * web). The pick feed is hidden on smaller screens, so the announcer sits outside it. Picks already
 * made when the room opens are not read out, and a batch caught up after a reconnect is read as a
 * count and the newest pick.
 */
export function PickAnnouncer({ picks }: { picks: readonly AnnouncedPick[] }) {
  const newest = picks.reduce<AnnouncedPick | null>(
    (latest, pick) => (!latest || pick.overall > latest.overall ? pick : latest),
    null
  );
  const newestOverall = newest?.overall ?? 0;
  const seenRef = useRef(newestOverall);
  const [announcement, setAnnouncement] = useState('');

  useEffect(() => {
    const seen = seenRef.current;
    seenRef.current = newestOverall;
    if (!newest || newestOverall <= seen) return;
    const arrived = picks.filter((pick) => pick.overall > seen).length;
    const pick = `pick ${newest.overall}, ${newest.player.name} to ${newest.member.displayName}.`;
    setAnnouncement(arrived > 1 ? `${arrived} new picks. The latest is ${pick}` : `New ${pick}`);
  }, [newest, newestOverall, picks]);

  return (
    <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
      {announcement}
    </p>
  );
}
