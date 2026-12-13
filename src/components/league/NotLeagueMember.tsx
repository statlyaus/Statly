import Link from 'next/link';

import { buttonStyles } from '@/components/ui/controlStyles';
import { RowChevron } from '@/components/ui/RowChevron';
import type { MemberLeagueOption } from '@/server/leagues/memberLeagueOptions';

/**
 * Shown when a signed-in viewer opens a league they have no active team in. A league that does not
 * exist and a private league they cannot see render the same text, without the league's name, so
 * the page never confirms that a league exists. The server still refuses every league read.
 */
export function NotLeagueMember({ leagues }: { leagues: MemberLeagueOption[] }) {
  return (
    <div className="px-4 py-10">
      <section className="mx-auto max-w-lg border border-border bg-card p-6 text-card-foreground">
        <h1 className="text-xl font-semibold">You&apos;re not in this league</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          This league isn&apos;t one of yours, or the link is out of date. Only a league&apos;s
          teams can see it.
        </p>

        {leagues.length > 0 ? (
          <div className="mt-6">
            <h2 className="text-sm font-semibold">Go to one of your leagues</h2>
            <ul
              aria-label="Your leagues"
              className="mt-2 divide-y divide-border border border-border"
            >
              {leagues.map((league) => (
                <li key={league.id}>
                  <Link
                    href={`/leagues/${encodeURIComponent(league.id)}`}
                    className="flex min-h-11 items-center justify-between gap-3 px-4 text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    <span className="min-w-0 break-words">{league.name}</span>
                    <RowChevron />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <Link href="/leagues" className={buttonStyles({ variant: 'primary', className: 'mt-6' })}>
            Go to your leagues
          </Link>
        )}

        <div className="mt-6 border-t border-border pt-5">
          <h2 className="text-sm font-semibold">Join or start a league</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Ask the commissioner for the league code, or set up a league of your own.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link
              href="/leagues/join"
              className={buttonStyles({ variant: leagues.length > 0 ? 'primary' : 'outline' })}
            >
              Enter a league code
            </Link>
            <Link href="/leagues/new" className={buttonStyles()}>
              Start a new league
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
