interface WaiverWireHeaderProps {
  userTeamName?: string;
  balanceLabel: string;
  pendingBids: number;
  poolSize: number;
}

/** Waiver Wire heading with the FAAB remaining, pending and pool figures. */
export function WaiverWireHeader({
  userTeamName,
  balanceLabel,
  pendingBids,
  poolSize,
}: WaiverWireHeaderProps) {
  return (
    <div className="flex flex-col gap-4 border-b border-border px-4 py-4 sm:px-5 lg:flex-row lg:items-start lg:justify-between">
      <div>
        <h2 className="text-lg font-semibold text-foreground">Waiver Wire</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {userTeamName
            ? `${userTeamName} can claim available free agents.`
            : 'Claim available free agents.'}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
        <div className="rounded-md border border-border bg-background px-3 py-2">
          <div className="text-xs font-medium text-muted-foreground">FAAB Remaining</div>
          <div className="mt-1 font-semibold text-foreground">{balanceLabel}</div>
        </div>
        <div className="rounded-md border border-border bg-background px-3 py-2">
          <div className="text-xs font-medium text-muted-foreground">Pending</div>
          <div className="mt-1 font-semibold text-foreground">${pendingBids}</div>
        </div>
        <div className="rounded-md border border-border bg-background px-3 py-2">
          <div className="text-xs font-medium text-muted-foreground">Pool</div>
          <div className="mt-1 font-semibold text-foreground">{poolSize}</div>
        </div>
      </div>
    </div>
  );
}
