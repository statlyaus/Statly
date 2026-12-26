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
    <div className="flex flex-col gap-4 border-b border-border px-4 py-4 sm:px-5 lg:flex-row lg:items-start lg:justify-between">
      <div>
        <h2 className="heading-section text-foreground">Waiver wire</h2>
        {closed ? null : (
          <p className="mt-1 text-sm text-muted-foreground">
            {userTeamName
              ? `${userTeamName} can claim available free agents.`
              : 'Claim available free agents.'}
          </p>
        )}
      </div>
      <div className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
        {showFaabStats ? (
          <>
            <div>
              <div className="text-xs font-medium text-muted-foreground">
                <abbr title="Free Agent Acquisition Budget" className="no-underline">
                  FAAB
                </abbr>{' '}
                remaining
              </div>
              <div className="mt-1 font-semibold text-foreground">{balanceLabel}</div>
            </div>
            <div>
              <div className="text-xs font-medium text-muted-foreground">Pending</div>
              <div className="mt-1 font-semibold text-foreground">${pendingBids}</div>
            </div>
          </>
        ) : (
          <>
            <div>
              <div className="text-xs font-medium text-muted-foreground">Waiver priority</div>
              <div className="mt-1 font-semibold text-foreground">
                {typeof waiverPriority === 'number' ? `#${waiverPriority}` : 'Not set'}
              </div>
            </div>
            <div>
              <div className="text-xs font-medium text-muted-foreground">Pending claims</div>
              <div className="mt-1 font-semibold text-foreground">{pendingClaimsCount}</div>
            </div>
          </>
        )}
        <div>
          <div className="text-xs font-medium text-muted-foreground">Pool</div>
          <div className="mt-1 font-semibold text-foreground">{poolSize ?? '–'}</div>
        </div>
      </div>
    </div>
  );
}
