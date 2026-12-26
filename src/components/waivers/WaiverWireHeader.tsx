import Link from 'next/link';

import { textLinkStyles } from '@/components/ui/controlStyles';

interface WaiverWireHeaderProps {
  userTeamName?: string;
  isFaab: boolean;
  balanceStatus: 'loading' | 'loaded' | 'failed';
  balanceLabel: string;
  pendingBids: number;
  pendingClaimsCount: number;
  waiverPriority?: number;
  /** Null until the first list arrives. */
  poolSize: number | null;
  /** Adds and claims are closed: say nothing about claiming. */
  closed?: boolean;
}

/** Waiver wire heading with FAAB balance or rolling priority, pending count, and pool size. */
export function WaiverWireHeader({
  userTeamName,
  isFaab,
  balanceStatus,
  balanceLabel,
  pendingBids,
  pendingClaimsCount,
  waiverPriority,
  poolSize,
  closed = false,
}: WaiverWireHeaderProps) {
  const showFaabStats = isFaab || balanceStatus !== 'loaded';

  return (
    <div className="flex flex-col gap-4 border-b border-border px-4 py-4 max-md:gap-2 max-md:px-3 max-md:py-3 md:px-5 lg:flex-row lg:items-start lg:justify-between">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-x-2">
          <h2 className="heading-section text-foreground">Waiver wire</h2>
          <Link
            href="/help#waivers"
            className={`${textLinkStyles} inline-flex min-h-11 items-center text-[0.8125rem] md:hidden`}
          >
            How waivers work
          </Link>
        </div>
        {closed ? null : (
          <p className="mt-1 text-sm text-muted-foreground max-md:hidden">
            {userTeamName
              ? `${userTeamName} can claim available free agents.`
              : 'Claim available free agents.'}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm md:grid md:grid-cols-3 md:gap-x-6 md:gap-y-3">
        {showFaabStats ? (
          <>
            <div className="max-md:flex max-md:items-baseline max-md:gap-1">
              <div className="text-xs font-medium text-muted-foreground">
                <abbr title="Free Agent Acquisition Budget" className="no-underline">
                  FAAB
                </abbr>{' '}
                remaining
              </div>
              <div className="font-semibold text-foreground md:mt-1">{balanceLabel}</div>
            </div>
            <div className="max-md:flex max-md:items-baseline max-md:gap-1">
              <div className="text-xs font-medium text-muted-foreground">Pending</div>
              <div className="font-semibold text-foreground md:mt-1">${pendingBids}</div>
            </div>
          </>
        ) : (
          <>
            <div className="max-md:flex max-md:items-baseline max-md:gap-1">
              <div className="text-xs font-medium text-muted-foreground">Waiver priority</div>
              <div className="font-semibold text-foreground md:mt-1">
                {typeof waiverPriority === 'number' ? `#${waiverPriority}` : 'Not set'}
              </div>
            </div>
            <div className="max-md:flex max-md:items-baseline max-md:gap-1">
              <div className="text-xs font-medium text-muted-foreground">Pending claims</div>
              <div className="font-semibold text-foreground md:mt-1">{pendingClaimsCount}</div>
            </div>
          </>
        )}
        <div className="max-md:flex max-md:items-baseline max-md:gap-1">
          <div className="text-xs font-medium text-muted-foreground">Pool</div>
          <div className="font-semibold text-foreground md:mt-1">{poolSize ?? '–'}</div>
        </div>
      </div>
    </div>
  );
}
