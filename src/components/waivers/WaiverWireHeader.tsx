interface WaiverWireHeaderProps {
  userTeamName?: string;
  balanceLabel: string;
  pendingBids: number;
  poolSize: number;
}

/** Waiver wire heading with the FAAB remaining, pending and pool figures. */
export function WaiverWireHeader({
  userTeamName,
  balanceLabel,
  pendingBids,
  poolSize,
}: WaiverWireHeaderProps) {
  return (
    <div className="flex flex-col gap-4 border-b border-border px-4 py-4 sm:px-5 lg:flex-row lg:items-start lg:justify-between">
      <div>
        <h2 className="text-lg font-semibold text-foreground">Waiver wire</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {userTeamName
            ? `${userTeamName} can claim available free agents.`
            : 'Claim available free agents.'}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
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
        <div>
          <div className="text-xs font-medium text-muted-foreground">Pool</div>
          <div className="mt-1 font-semibold text-foreground">{poolSize}</div>
        </div>
      </div>
    </div>
  );
}
