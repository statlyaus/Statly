'use client';

import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';

import { LeagueKeeperImportPanel } from '@/components/league/LeagueKeeperImportPanel';
import { alertStyles, badgeStyles, buttonStyles, fieldStyles } from '@/components/ui/controlStyles';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import type { KeeperImportPlayerPoolItem } from '@/lib/leagues/keeperImport';
import { formatLeagueTime } from '@/lib/leagueTime';
import type { LeagueKeepersReadModel, TeamKeeperState } from '@/server/leagues/keeperCommands';

interface LeagueKeepersPanelProps {
  leagueId: string;
  currentUserId?: string;
}

/**
 * Pre-draft keeper selection and league-wide keeper summary shown on the League Draft tab when
 * `keeperCount > 0`. Stays hidden for standard redraft leagues (`keeperCount === 0`).
 */
export function LeagueKeepersPanel({
  leagueId,
  currentUserId,
}: LeagueKeepersPanelProps): React.JSX.Element | null {
  const titleId = useId();
  const teamSelectId = useId();
  const [data, setData] = useState<LeagueKeepersReadModel | null>(null);
  const [activeMemberId, setActiveMemberId] = useState<string>('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [loadingPool, setLoadingPool] = useState(false);
  const [playerPool, setPlayerPool] = useState<KeeperImportPlayerPoolItem[] | null>(null);

  const syncTeamSelection = useCallback((model: LeagueKeepersReadModel, preferredId?: string) => {
    const chosen =
      (preferredId ? model.teams.find((team) => team.memberId === preferredId) : null) ??
      model.teams.find((team) => team.isViewer) ??
      (model.canManage ? (model.teams[0] ?? null) : null);
    setActiveMemberId(chosen?.memberId ?? '');
    setSelectedIds(chosen ? chosen.keptPlayers.map((player) => player.playerId) : []);
  }, []);

  useEffect(() => {
    setImportOpen(false);
    setPlayerPool(null);
    setStatusMessage(null);
    setErrorMessage(null);
    setLoadFailed(false);
    if (!currentUserId) return;
    let cancelled = false;
    void authenticatedFetch(
      `/api/leagues/${encodeURIComponent(leagueId)}/keepers`,
      undefined,
      currentUserId
    )
      .then((res) => res.json())
      .then((payload: { success?: boolean; data?: LeagueKeepersReadModel }) => {
        if (cancelled) return;
        if (!payload?.success || !payload.data) {
          setLoadFailed(true);
          return;
        }
        setData(payload.data);
        syncTeamSelection(payload.data);
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      });

    return () => {
      cancelled = true;
    };
  }, [currentUserId, leagueId, loadAttempt, syncTeamSelection]);

  const activeTeam: TeamKeeperState | null = useMemo(
    () => data?.teams.find((team) => team.memberId === activeMemberId) ?? null,
    [data, activeMemberId]
  );

  if (!data && loadFailed) {
    return (
      <section className="border border-border bg-card p-5 max-md:p-4" aria-labelledby={titleId}>
        <h2 id={titleId} className="heading-card text-foreground">
          Keeper selections
        </h2>
        <div className={alertStyles({ tone: 'error', className: 'mt-3 space-y-3 p-4 text-sm' })}>
          <p role="alert">
            Keepers did not load. If your league keeps players, check yours are saved before the
            draft.
          </p>
          <button
            type="button"
            onClick={() => setLoadAttempt((attempt) => attempt + 1)}
            className={buttonStyles()}
          >
            Try again
          </button>
        </div>
      </section>
    );
  }

  if (!data || data.keeperCount <= 0) {
    return null;
  }

  const canEditActiveTeam = Boolean(
    activeTeam &&
    !data.draftStarted &&
    (data.canManage || (activeTeam.isViewer && !data.deadlinePassed && !data.viewerIsBloodsucker))
  );
  const eligiblePlayers = activeTeam?.eligiblePlayers ?? [];
  const savedKey = (activeTeam?.keptPlayers.map((p) => p.playerId) ?? []).slice().sort().join(',');
  const currentKey = selectedIds.slice().sort().join(',');
  const isDirty = savedKey !== currentKey;

  const handleSelectTeam = (memberId: string) => {
    setActiveMemberId(memberId);
    const nextTeam = data.teams.find((team) => team.memberId === memberId);
    setSelectedIds(nextTeam ? nextTeam.keptPlayers.map((player) => player.playerId) : []);
    setStatusMessage(null);
    setErrorMessage(null);
  };

  const togglePlayer = (playerId: string) => {
    setStatusMessage(null);
    setErrorMessage(null);
    setSelectedIds((prev) => {
      if (prev.includes(playerId)) {
        return prev.filter((id) => id !== playerId);
      }
      if (prev.length >= data.keeperCount) {
        return prev;
      }
      return [...prev, playerId];
    });
  };

  const handleSave = async () => {
    if (!activeTeam || !canEditActiveTeam || saving) return;
    setSaving(true);
    setStatusMessage(null);
    setErrorMessage(null);
    try {
      const response = await authenticatedFetch(
        `/api/leagues/${encodeURIComponent(leagueId)}/keepers`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            memberId: activeTeam.memberId,
            playerIds: selectedIds,
          }),
        },
        currentUserId
      );
      const payload = (await response.json().catch(() => null)) as {
        success?: boolean;
        data?: LeagueKeepersReadModel;
        error?: string;
      } | null;
      if (!response.ok || !payload?.success || !payload.data) {
        throw new Error(payload?.error || "Keeper selections weren't saved. Try again.");
      }
      setData(payload.data);
      syncTeamSelection(payload.data, activeTeam.memberId);
      setStatusMessage(
        `Saved ${selectedIds.length} ${selectedIds.length === 1 ? 'keeper' : 'keepers'} for ${activeTeam.teamName}.`
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Keeper selections weren't saved. Try again."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleOpenImport = async () => {
    if (loadingPool || !currentUserId) return;
    setStatusMessage(null);
    setErrorMessage(null);
    setImportOpen(true);
    setLoadingPool(true);
    try {
      const response = await authenticatedFetch(
        `/api/leagues/${encodeURIComponent(leagueId)}/keepers?includePool=1`,
        undefined,
        currentUserId
      );
      const payload = (await response.json().catch(() => null)) as {
        success?: boolean;
        data?: LeagueKeepersReadModel;
        error?: string;
      } | null;
      if (!response.ok || !payload?.success || !payload.data) {
        throw new Error(payload?.error || 'Could not load the AFL player pool. Try again.');
      }
      setData(payload.data);
      syncTeamSelection(payload.data, activeMemberId);
      setPlayerPool(payload.data.playerPool ?? []);
    } catch (error) {
      setImportOpen(false);
      setErrorMessage(
        error instanceof Error ? error.message : 'Could not load the AFL player pool. Try again.'
      );
    } finally {
      setLoadingPool(false);
    }
  };

  return (
    <section className="border border-border bg-card p-5 max-md:p-4" aria-labelledby={titleId}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck aria-hidden="true" className="size-5 text-primary" />
            <h2 id={titleId} className="heading-card text-foreground">
              Keeper selections
            </h2>
            <span className={badgeStyles({ tone: 'neutral', size: 'xs', caps: false })}>
              Up to {data.keeperCount} {data.keeperCount === 1 ? 'keeper' : 'keepers'}
            </span>
            {(data.draftStarted || data.deadlinePassed) && (
              <span className={badgeStyles({ tone: 'warning', size: 'xs', caps: false })}>
                <Lock aria-hidden="true" className="size-3" />
                {data.draftStarted ? 'Locked for draft' : 'Deadline passed'}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Kept players fill each team’s earliest owned draft picks automatically when the draft
            starts.
            {data.keeperLockAt
              ? ` Lock deadline: ${formatLeagueTime(data.keeperLockAt, data.timeZone)}.`
              : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {data.canManage && !data.draftStarted && data.hasPriorSeasonRoster && !importOpen && (
            <button
              type="button"
              onClick={() => void handleOpenImport()}
              className={buttonStyles({ variant: 'outline', size: 'sm' })}
            >
              Update imported rosters
            </button>
          )}
          {data.canManage && data.hasPriorSeasonRoster && data.teams.length > 1 && (
            <label className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <span className="shrink-0">Manage team</span>
              <select
                id={teamSelectId}
                value={activeMemberId}
                onChange={(event) => handleSelectTeam(event.target.value)}
                className={fieldStyles({ size: 'sm', className: 'min-w-[11rem] text-sm' })}
              >
                {data.teams.map((team) => (
                  <option key={team.memberId} value={team.memberId}>
                    {team.teamName} ({team.keptPlayers.length}/{data.keeperCount})
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </div>

      {importOpen &&
        data.canManage &&
        !data.draftStarted &&
        (loadingPool ? (
          <p
            role="status"
            className="mt-4 border border-border bg-background p-3 text-sm text-muted-foreground"
          >
            Loading AFL player pool…
          </p>
        ) : playerPool ? (
          <LeagueKeeperImportPanel
            leagueId={leagueId}
            currentUserId={currentUserId}
            keeperCount={data.keeperCount}
            teams={data.teams}
            unclaimedSlots={data.unclaimedSlots}
            playerPool={playerPool}
            leagueCategories={data.leagueCategories}
            unclaimedSlotNames={data.unclaimedSlotNames}
            onCancel={() => setImportOpen(false)}
            onImported={(nextModel, summary) => {
              setData(nextModel);
              syncTeamSelection(nextModel, activeMemberId);
              setImportOpen(false);
              setStatusMessage(summary);
            }}
          />
        ) : null)}

      {(!data.hasPriorSeasonRoster || !activeTeam) && statusMessage && (
        <p role="status" className="mt-3 text-xs font-medium text-primary">
          {statusMessage}
        </p>
      )}
      {(!data.hasPriorSeasonRoster || !activeTeam) && errorMessage && (
        <p role="alert" className="mt-3 text-xs font-medium text-destructive-text">
          {errorMessage}
        </p>
      )}

      {!data.hasPriorSeasonRoster ? (
        data.canManage && !data.draftStarted ? (
          !importOpen ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border border-border bg-background p-4">
              <p className="max-w-xl text-sm text-muted-foreground">
                Moving an existing keeper league onto Statly? Import last season’s squads or locked
                keepers now so coaches don’t have to wait a full season to retain players.
              </p>
              <button
                type="button"
                onClick={() => void handleOpenImport()}
                className={buttonStyles({ variant: 'primary', size: 'sm' })}
              >
                Import last season’s rosters
              </button>
            </div>
          ) : null
        ) : (
          <p className="mt-4 border border-border bg-background p-3 text-sm text-muted-foreground">
            Waiting on prior-season rosters. Once your commissioner imports last season’s squads (or
            a season rolls over), you can lock in your keepers here before the draft.
          </p>
        )
      ) : (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {activeTeam ? (
            <div className="border border-border bg-background p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    {activeTeam.isViewer ? 'Your eligible roster' : `${activeTeam.teamName} roster`}
                  </h3>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {selectedIds.length} of {data.keeperCount} selected
                  </p>
                </div>
                {canEditActiveTeam && (
                  <button
                    type="button"
                    onClick={() => void handleSave()}
                    disabled={saving || !isDirty}
                    className={buttonStyles({ variant: 'primary', size: 'sm' })}
                  >
                    {saving ? 'Saving…' : 'Save keepers'}
                  </button>
                )}
              </div>

              {eligiblePlayers.length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">
                  No active players carried over from last season for this team.
                </p>
              ) : (
                <div
                  role="group"
                  aria-label={`Eligible keepers for ${activeTeam.teamName}`}
                  className="mt-3 grid max-h-64 gap-1.5 overflow-y-auto pr-1"
                >
                  {eligiblePlayers.map((player) => {
                    const checked = selectedIds.includes(player.playerId);
                    const disabled =
                      !canEditActiveTeam ||
                      saving ||
                      (!checked && selectedIds.length >= data.keeperCount);
                    return (
                      <label
                        key={player.playerId}
                        className={`flex min-h-11 items-center justify-between gap-2 rounded-cut border px-3 py-2 text-sm ${
                          checked
                            ? 'border-product-accent bg-accent text-foreground'
                            : 'border-border bg-card text-foreground'
                        } ${disabled ? 'cursor-not-allowed opacity-70' : 'cursor-pointer hover:bg-muted'}`}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={disabled}
                            onChange={() => togglePlayer(player.playerId)}
                            className="size-4 accent-primary"
                          />
                          <span className="truncate font-medium">{player.name}</span>
                        </span>
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {player.position} · {player.club}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}

              {statusMessage && (
                <p role="status" className="mt-3 text-xs font-medium text-primary">
                  {statusMessage}
                </p>
              )}
              {errorMessage && (
                <p role="alert" className="mt-3 text-xs font-medium text-destructive-text">
                  {errorMessage}
                </p>
              )}
            </div>
          ) : data.viewerIsBloodsucker ? (
            <div className="border border-border bg-background p-4">
              <h3 className="text-sm font-semibold text-foreground">Your team</h3>
              <p className="mt-2 text-sm text-muted-foreground">
                As the Bloodsucker, you skip the draft and do not retain keepers. Your roster will
                be filled from the remaining player pool once the draft finishes.
              </p>
            </div>
          ) : null}

          <div className="border border-border bg-background p-4">
            <h3 className="text-sm font-semibold text-foreground">League keeper summary</h3>
            <ul className="mt-3 divide-y divide-border border border-border bg-card">
              {data.teams.map((team) => (
                <li key={team.memberId} className="px-3 py-2 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-foreground">{team.teamName}</span>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {team.keptPlayers.length}/{data.keeperCount} kept
                    </span>
                  </div>
                  {team.keptPlayers.length > 0 ? (
                    <p className="mt-1 text-xs text-muted-foreground">
                      {team.keptPlayers.map((player) => player.name).join(', ')}
                    </p>
                  ) : (
                    <p className="mt-1 text-xs text-muted-foreground">No keepers selected yet</p>
                  )}
                </li>
              ))}
              {(data.unclaimedSlots ?? []).map((slot) => (
                <li key={`slot:${slot.migrationSlotId}`} className="px-3 py-2 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-foreground">{slot.teamName}</span>
                      <span className={badgeStyles({ tone: 'neutral', size: 'xs', caps: false })}>
                        Unclaimed
                      </span>
                    </div>
                    <span className="text-xs tabular-nums text-muted-foreground">
                      {slot.eligibleCount > 0 ? `${slot.eligibleCount} staged` : 'No roster staged'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {slot.eligibleCount > 0
                      ? 'Prior-season roster staged. Transfers automatically when a coach claims this team.'
                      : 'Waiting for a coach to claim this team.'}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
