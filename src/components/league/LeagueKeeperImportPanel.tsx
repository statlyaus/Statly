// cspell:words Bazza Bontempelli Daicos STKilda
'use client';

import { useId, useMemo, useState, type ReactElement } from 'react';

import { alertStyles, badgeStyles, buttonStyles, fieldStyles } from '@/components/ui/controlStyles';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import {
  parseKeeperRosterPaste,
  recomputeKeeperImportDuplicates,
  summarizeTeamCategoryFit,
  type KeeperImportPlayerPoolItem,
  type ParsedKeeperPlayerEntry,
  type ParsedTeamKeeperImport,
} from '@/lib/leagues/keeperImport';
import { cn } from '@/lib/utils';
import type {
  ImportPriorRosterTeamInput,
  LeagueKeepersReadModel,
  TeamKeeperState,
  UnclaimedSlotKeeperState,
} from '@/server/leagues/keeperCommands';
import {
  FANTASY_CATEGORIES,
  REAL_DATA_NINE_CATEGORY_PRESET,
  type FantasyCategoryKey,
} from '@/types/fantasyCategories';

interface LeagueKeeperImportPanelProps {
  leagueId: string;
  currentUserId?: string;
  keeperCount: number;
  teams: readonly TeamKeeperState[];
  unclaimedSlots?: readonly UnclaimedSlotKeeperState[];
  playerPool: readonly KeeperImportPlayerPoolItem[];
  leagueCategories?: readonly FantasyCategoryKey[];
  unclaimedSlotNames?: readonly string[];
  onImported: (nextModel: LeagueKeepersReadModel, summaryMessage: string) => void;
  onCancel: () => void;
}

type ImportTargetDescriptor =
  | { targetId: string; kind: 'member'; memberId: string; teamName: string; isUnclaimed: false }
  | {
      targetId: string;
      kind: 'slot';
      migrationSlotId: string;
      teamName: string;
      isUnclaimed: true;
    };

function buildImportTargets(
  teams: readonly TeamKeeperState[],
  unclaimedSlots: readonly UnclaimedSlotKeeperState[]
): ImportTargetDescriptor[] {
  return [
    ...teams.map((team) => ({
      targetId: `member:${team.memberId}`,
      kind: 'member' as const,
      memberId: team.memberId,
      teamName: team.teamName,
      isUnclaimed: false as const,
    })),
    ...unclaimedSlots.map((slot) => ({
      targetId: `slot:${slot.migrationSlotId}`,
      kind: 'slot' as const,
      migrationSlotId: slot.migrationSlotId,
      teamName: slot.teamName,
      isUnclaimed: true as const,
    })),
  ];
}

function buildInitialTeams(
  teams: readonly TeamKeeperState[],
  unclaimedSlots: readonly UnclaimedSlotKeeperState[],
  poolById: ReadonlyMap<string, KeeperImportPlayerPoolItem>
): ParsedTeamKeeperImport[] {
  const toEntries = (eligiblePlayers: TeamKeeperState['eligiblePlayers']) =>
    (eligiblePlayers ?? []).map((existing) => {
      const pooled = poolById.get(existing.playerId) ?? {
        id: existing.playerId,
        name: existing.name,
        club: existing.club,
        position: existing.position,
        active: true,
      };
      return {
        rawText: existing.name,
        status: 'matched' as const,
        player: pooled,
        candidates: [],
        duplicateAcrossTeams: false,
      };
    });

  return recomputeKeeperImportDuplicates([
    ...teams.map((team) => ({
      memberId: `member:${team.memberId}`,
      teamName: team.teamName,
      entries: toEntries(team.eligiblePlayers),
    })),
    ...unclaimedSlots.map((slot) => ({
      memberId: `slot:${slot.migrationSlotId}`,
      teamName: slot.teamName,
      entries: toEntries(slot.eligiblePlayers),
    })),
  ]);
}

const STANDOUT_PLAYER_Z_THRESHOLD = 0.35;

function topPlayerCategoryBadges(
  player: KeeperImportPlayerPoolItem,
  categories: readonly FantasyCategoryKey[],
  maxBadges: number
): string[] {
  if (!player.categoryZScores || maxBadges <= 0) return [];
  return categories
    .map((key) => ({
      shortLabel: FANTASY_CATEGORIES[key]?.shortLabel ?? key,
      z: player.categoryZScores?.[key],
    }))
    .filter(
      (item): item is { shortLabel: string; z: number } =>
        typeof item.z === 'number' &&
        Number.isFinite(item.z) &&
        item.z >= STANDOUT_PLAYER_Z_THRESHOLD
    )
    .sort((a, b) => b.z - a.z)
    .slice(0, maxBadges)
    .map((item) => `${item.shortLabel} +${item.z.toFixed(1)}`);
}

function shouldDefaultApplyAsKeepers(
  teams: readonly TeamKeeperState[],
  keeperCount: number
): boolean {
  const populated = teams.filter((team) => (team.eligiblePlayers?.length ?? 0) > 0);
  if (populated.length === 0) return true;
  return populated.every((team) => {
    const count = team.eligiblePlayers?.length ?? 0;
    return count <= keeperCount && team.keptPlayers.length === count;
  });
}

export function LeagueKeeperImportPanel({
  leagueId,
  currentUserId,
  keeperCount,
  teams,
  unclaimedSlots = [],
  playerPool,
  leagueCategories = REAL_DATA_NINE_CATEGORY_PRESET,
  unclaimedSlotNames = [],
  onImported,
  onCancel,
}: LeagueKeeperImportPanelProps): ReactElement {
  const pasteId = useId();
  const targetTeamSelectId = useId();
  const quickTeamSelectId = useId();
  const quickSearchId = useId();

  const poolById = useMemo(
    () => new Map(playerPool.map((player) => [player.id, player])),
    [playerPool]
  );

  const importTargets = useMemo(
    () => buildImportTargets(teams, unclaimedSlots),
    [teams, unclaimedSlots]
  );

  const targetById = useMemo(
    () => new Map(importTargets.map((target) => [target.targetId, target])),
    [importTargets]
  );

  const fallbackUnclaimedSlotNames = useMemo(() => {
    const knownSlotNames = new Set(unclaimedSlots.map((slot) => slot.teamName.toLowerCase()));
    return unclaimedSlotNames.filter((name) => !knownSlotNames.has(name.toLowerCase()));
  }, [unclaimedSlotNames, unclaimedSlots]);

  const initiallyPopulatedTargetIds = useMemo(
    () =>
      new Set([
        ...teams
          .filter(
            (team) =>
              team.eligibleCount > 0 ||
              (team.eligiblePlayers?.length ?? 0) > 0 ||
              team.keptPlayers.length > 0
          )
          .map((team) => `member:${team.memberId}`),
        ...unclaimedSlots
          .filter((slot) => slot.eligibleCount > 0 || (slot.eligiblePlayers?.length ?? 0) > 0)
          .map((slot) => `slot:${slot.migrationSlotId}`),
      ]),
    [teams, unclaimedSlots]
  );

  const [pasteText, setPasteText] = useState('');
  const [pasteTargetId, setPasteTargetId] = useState<string>('');
  const [teamImports, setTeamImports] = useState<ParsedTeamKeeperImport[]>(() =>
    buildInitialTeams(teams, unclaimedSlots, poolById)
  );
  const [unclaimedMatched, setUnclaimedMatched] = useState<string[]>([]);
  const [unmatchedTeams, setUnmatchedTeams] = useState<string[]>([]);
  const [applyAsKeepers, setApplyAsKeepers] = useState(() =>
    shouldDefaultApplyAsKeepers(teams, keeperCount)
  );
  const [quickTeamId, setQuickTeamId] = useState<string>(importTargets[0]?.targetId ?? '');
  const [quickQuery, setQuickQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const activePlayers = useMemo(() => playerPool.filter((player) => player.active), [playerPool]);

  const quickResults = useMemo(() => {
    const q = quickQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    return activePlayers
      .filter(
        (player) => player.name.toLowerCase().includes(q) || player.club.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [activePlayers, quickQuery]);

  const handleParsePaste = () => {
    setErrorMessage(null);
    const parsed = parseKeeperRosterPaste(
      pasteText,
      importTargets.map((target) => ({ memberId: target.targetId, teamName: target.teamName })),
      playerPool,
      {
        ...(pasteTargetId ? { defaultMemberId: pasteTargetId } : {}),
        unclaimedSlotNames: fallbackUnclaimedSlotNames,
      }
    );

    const merged = teamImports.map((existing) => {
      const incoming = parsed.teams.find((t) => t.memberId === existing.memberId);
      if (!incoming || incoming.entries.length === 0) return existing;
      return incoming;
    });
    const recomputed = recomputeKeeperImportDuplicates(merged);
    setTeamImports(recomputed);
    setUnclaimedMatched(parsed.unclaimedTeamsMatched);
    setUnmatchedTeams(parsed.unmatchedTeamNames);

    const anyJoinedExceedsCap = recomputed.some((team) => {
      const descriptor = targetById.get(team.memberId);
      if (!descriptor || descriptor.isUnclaimed) return false;
      return (
        team.entries.filter((entry) => entry.status === 'matched' && entry.player).length >
        keeperCount
      );
    });
    if (anyJoinedExceedsCap) {
      setApplyAsKeepers(false);
    }
  };

  const handleResolveAmbiguous = (memberId: string, entryIndex: number, chosenPlayerId: string) => {
    const chosen = poolById.get(chosenPlayerId);
    if (!chosen) return;
    setErrorMessage(null);
    setTeamImports((prev) =>
      recomputeKeeperImportDuplicates(
        prev.map((team) => {
          if (team.memberId !== memberId) return team;
          const nextEntries: ParsedKeeperPlayerEntry[] = team.entries.map((entry, idx) =>
            idx === entryIndex
              ? {
                  ...entry,
                  status: 'matched',
                  player: chosen,
                  candidates: [],
                }
              : entry
          );
          return { ...team, entries: nextEntries };
        })
      )
    );
  };

  const handleRemoveEntry = (memberId: string, entryIndex: number) => {
    setErrorMessage(null);
    setTeamImports((prev) =>
      recomputeKeeperImportDuplicates(
        prev.map((team) =>
          team.memberId === memberId
            ? { ...team, entries: team.entries.filter((_, idx) => idx !== entryIndex) }
            : team
        )
      )
    );
  };

  const handleQuickAddPlayer = (player: KeeperImportPlayerPoolItem) => {
    if (!quickTeamId) return;
    setErrorMessage(null);
    setTeamImports((prev) => {
      const next = recomputeKeeperImportDuplicates(
        prev.map((team) =>
          team.memberId === quickTeamId
            ? {
                ...team,
                entries: [
                  ...team.entries,
                  {
                    rawText: player.name,
                    status: 'matched' as const,
                    player,
                    candidates: [],
                    duplicateAcrossTeams: false,
                  },
                ],
              }
            : team
        )
      );
      const target = next.find((team) => team.memberId === quickTeamId);
      const descriptor = targetById.get(quickTeamId);
      if (
        target &&
        descriptor &&
        !descriptor.isUnclaimed &&
        target.entries.filter((entry) => entry.status === 'matched' && entry.player).length >
          keeperCount
      ) {
        setApplyAsKeepers(false);
      }
      return next;
    });
    setQuickQuery('');
  };

  const rostersToSubmit = useMemo<ImportPriorRosterTeamInput[]>(() => {
    const result: ImportPriorRosterTeamInput[] = [];
    for (const team of teamImports) {
      const descriptor = targetById.get(team.memberId);
      if (!descriptor) continue;
      const playerIds = team.entries
        .filter((entry) => entry.status === 'matched' && entry.player)
        .map((entry) => entry.player!.id);
      if (playerIds.length === 0 && !initiallyPopulatedTargetIds.has(team.memberId)) {
        continue;
      }
      if (descriptor.kind === 'slot') {
        result.push({ migrationSlotId: descriptor.migrationSlotId, playerIds });
      } else {
        result.push({ memberId: descriptor.memberId, playerIds });
      }
    }
    return result;
  }, [initiallyPopulatedTargetIds, targetById, teamImports]);

  const totalMatchedCount = rostersToSubmit.reduce(
    (sum, roster) => sum + roster.playerIds.length,
    0
  );
  const unresolvedAmbiguousCount = teamImports.reduce(
    (sum, team) => sum + team.entries.filter((entry) => entry.status === 'ambiguous').length,
    0
  );
  const duplicateConflictCount = teamImports.reduce(
    (sum, team) => sum + team.entries.filter((entry) => entry.duplicateAcrossTeams).length,
    0
  );
  const unmatchedCount = teamImports.reduce(
    (sum, team) => sum + team.entries.filter((entry) => entry.status === 'unmatched').length,
    0
  );
  const joinedRostersWithPlayers = rostersToSubmit.filter(
    (roster) => Boolean(roster.memberId) && roster.playerIds.length > 0
  );
  const unclaimedRostersWithPlayers = rostersToSubmit.filter(
    (roster) => Boolean(roster.migrationSlotId) && roster.playerIds.length > 0
  );
  const anyJoinedTeamOverKeeperCap = joinedRostersWithPlayers.some(
    (roster) => roster.playerIds.length > keeperCount
  );

  const canSave =
    !saving &&
    rostersToSubmit.length > 0 &&
    unresolvedAmbiguousCount === 0 &&
    duplicateConflictCount === 0;

  const handleSaveImport = async () => {
    if (!canSave) return;
    setSaving(true);
    setErrorMessage(null);
    try {
      const effectiveApplyAsKeepers =
        applyAsKeepers && joinedRostersWithPlayers.length > 0 && !anyJoinedTeamOverKeeperCap;
      const nonEmptyTeamsCount = rostersToSubmit.filter((r) => r.playerIds.length > 0).length;

      const response = await authenticatedFetch(
        `/api/leagues/${encodeURIComponent(leagueId)}/keepers`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            applyAsKeepers: effectiveApplyAsKeepers,
            rosters: rostersToSubmit,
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
        throw new Error(
          payload?.error || "Prior-season rosters weren't imported. Try again in a moment."
        );
      }

      const summary =
        totalMatchedCount === 0
          ? 'Cleared imported prior-season rosters.'
          : joinedRostersWithPlayers.length === 0 && unclaimedRostersWithPlayers.length > 0
            ? `Staged ${totalMatchedCount} prior-season ${totalMatchedCount === 1 ? 'player' : 'players'} across ${nonEmptyTeamsCount} unclaimed ${nonEmptyTeamsCount === 1 ? 'team' : 'teams'}.`
            : effectiveApplyAsKeepers
              ? `Imported ${totalMatchedCount} ${totalMatchedCount === 1 ? 'keeper' : 'keepers'} across ${nonEmptyTeamsCount} ${nonEmptyTeamsCount === 1 ? 'team' : 'teams'}.`
              : `Imported ${totalMatchedCount} prior-season ${totalMatchedCount === 1 ? 'player' : 'players'} across ${nonEmptyTeamsCount} ${nonEmptyTeamsCount === 1 ? 'team' : 'teams'}.`;

      onImported(payload.data, summary);
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Prior-season rosters weren't imported. Try again in a moment."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-4 space-y-4 border border-border bg-background p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-foreground">
            Import last season’s rosters or keepers
          </h3>
          <p className="mt-1 text-xs leading-5 text-muted-foreground">
            Paste rows from a spreadsheet or your group chat, or search players team by team.
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className={buttonStyles({ variant: 'ghost', size: 'sm' })}
        >
          Close
        </button>
      </div>

      {unclaimedSlots.length > 0 ? (
        <div role="note" className={cn(alertStyles({ tone: 'info' }), 'p-3 text-xs')}>
          {unclaimedSlots.length === 1
            ? `${unclaimedSlots[0]!.teamName} has not been claimed yet. Stage its prior-season roster now and it will transfer automatically when the coach claims their invite.`
            : `${unclaimedSlots.length} teams have not been claimed yet (${unclaimedSlots.map((slot) => slot.teamName).join(', ')}). Stage their prior-season rosters now and each squad will transfer automatically when its coach claims their invite.`}
        </div>
      ) : fallbackUnclaimedSlotNames.length > 0 ? (
        <div role="note" className={cn(alertStyles({ tone: 'info' }), 'p-3 text-xs')}>
          Waiting on {fallbackUnclaimedSlotNames.join(', ')} to claim their invite link. Import
          joined teams now and add remaining squads once those coaches join.
        </div>
      ) : null}

      <div className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor={pasteId} className="text-xs font-semibold text-foreground">
            Paste rosters or keepers
          </label>
          <div className="flex items-center gap-2">
            <label htmlFor={targetTeamSelectId} className="text-xs text-muted-foreground">
              Paste mode
            </label>
            <select
              id={targetTeamSelectId}
              value={pasteTargetId}
              onChange={(event) => setPasteTargetId(event.target.value)}
              className={fieldStyles({ size: 'sm', className: 'text-xs' })}
            >
              <option value="">All teams (Team: Players or CSV)</option>
              {importTargets.map((target) => (
                <option key={target.targetId} value={target.targetId}>
                  Single team: {target.teamName}
                  {target.isUnclaimed ? ' (Unclaimed)' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        <textarea
          id={pasteId}
          value={pasteText}
          onChange={(event) => setPasteText(event.target.value)}
          placeholder={
            'Daicos & Chill: Nick Daicos, Sam Taylor\nBontempelli FC: Marcus Bontempelli, Max King (STK)'
          }
          className={cn(fieldStyles({ size: 'area' }), 'font-sans text-sm')}
        />

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!pasteText.trim()}
            onClick={handleParsePaste}
            className={buttonStyles({ variant: 'outline', size: 'sm' })}
          >
            Match players
          </button>
        </div>
      </div>

      {importTargets.length > 0 && (
        <div className="border-t border-border pt-3">
          <div className="grid gap-2 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)]">
            <div>
              <label htmlFor={quickTeamSelectId} className="text-xs font-semibold text-foreground">
                Add player to team
              </label>
              <select
                id={quickTeamSelectId}
                value={quickTeamId}
                onChange={(event) => setQuickTeamId(event.target.value)}
                className={cn(fieldStyles(), 'mt-1 text-sm')}
              >
                {importTargets.map((target) => (
                  <option key={target.targetId} value={target.targetId}>
                    {target.teamName}
                    {target.isUnclaimed ? ' (Unclaimed)' : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={quickSearchId} className="text-xs font-semibold text-foreground">
                Search AFL player
              </label>
              <input
                id={quickSearchId}
                type="search"
                enterKeyHint="search"
                value={quickQuery}
                onChange={(event) => setQuickQuery(event.target.value)}
                placeholder="Type a player name or club…"
                className={cn(fieldStyles(), 'mt-1 text-sm')}
              />
            </div>
          </div>

          {quickResults.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {quickResults.map((player) => (
                <button
                  key={player.id}
                  type="button"
                  onClick={() => handleQuickAddPlayer(player)}
                  className={buttonStyles({ variant: 'outline', size: 'sm' })}
                >
                  + {player.name} ({player.position} · {player.club})
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {unclaimedMatched.length > 0 && (
        <div role="note" className={cn(alertStyles({ tone: 'outage' }), 'p-3 text-xs')}>
          Skipped {unclaimedMatched.join(', ')} because those imported teams haven’t been claimed
          from your invite link yet.
        </div>
      )}

      {unmatchedTeams.length > 0 && (
        <div role="note" className={cn(alertStyles({ tone: 'outage' }), 'p-3 text-xs')}>
          Couldn’t match team names: {unmatchedTeams.join(', ')}. Check spelling against your joined
          teams or pick a single team in Paste mode.
        </div>
      )}

      <div className="divide-y divide-border border-t border-border">
        {teamImports.map((team) => {
          const descriptor = targetById.get(team.memberId);
          const isUnclaimed = Boolean(descriptor?.isUnclaimed);
          const matchedPlayers = team.entries
            .filter((entry) => entry.status === 'matched' && entry.player)
            .map((entry) => entry.player!);
          const fit = summarizeTeamCategoryFit(matchedPlayers, leagueCategories);

          return (
            <div key={team.memberId} className="py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-foreground">{team.teamName}</span>
                  {isUnclaimed && (
                    <span className={badgeStyles({ tone: 'neutral', size: 'xs', caps: false })}>
                      Unclaimed
                    </span>
                  )}
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {matchedPlayers.length} matched
                  </span>
                </div>
                {(fit.strongest.length > 0 || fit.weakest.length > 0) && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {fit.strongest.length > 0 && (
                      <span className={badgeStyles({ tone: 'neutral', size: 'xs', caps: false })}>
                        Strong: {fit.strongest.map((c) => c.shortLabel).join(', ')}
                      </span>
                    )}
                    {fit.weakest.length > 0 && (
                      <span className={badgeStyles({ tone: 'muted', size: 'xs', caps: false })}>
                        Thin: {fit.weakest.map((c) => c.shortLabel).join(', ')}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {team.entries.length === 0 ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  {isUnclaimed
                    ? 'No staged players for this unclaimed team yet.'
                    : 'No players listed for this team yet.'}
                </p>
              ) : (
                <ul className="mt-2 divide-y divide-border">
                  {team.entries.map((entry, idx) => (
                    <li
                      key={`${team.memberId}-${idx}-${entry.rawText}`}
                      className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                    >
                      {entry.status === 'matched' && entry.player ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-foreground">{entry.player.name}</span>
                          <span className="text-xs text-muted-foreground">
                            {entry.player.position} · {entry.player.club}
                          </span>
                          {topPlayerCategoryBadges(
                            entry.player,
                            leagueCategories,
                            entry.duplicateAcrossTeams ? 2 : 3
                          ).map((label) => (
                            <span
                              key={label}
                              className={badgeStyles({ tone: 'neutral', size: 'xs', caps: false })}
                            >
                              {label}
                            </span>
                          ))}
                          {entry.duplicateAcrossTeams && (
                            <span
                              className={badgeStyles({ tone: 'danger', size: 'xs', caps: false })}
                            >
                              Duplicate across teams
                            </span>
                          )}
                        </div>
                      ) : entry.status === 'ambiguous' ? (
                        <div className="flex flex-1 flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-foreground">
                            “{entry.rawText}”{' '}
                            {entry.candidates.length === 1
                              ? 'may be this player:'
                              : 'matches multiple players:'}
                          </span>
                          <select
                            aria-label={`Choose player for ${entry.rawText}`}
                            defaultValue=""
                            onChange={(event) => {
                              if (event.target.value) {
                                handleResolveAmbiguous(team.memberId, idx, event.target.value);
                              }
                            }}
                            className={fieldStyles({
                              size: 'sm',
                              className: 'min-w-[13rem] text-xs',
                            })}
                          >
                            <option value="" disabled>
                              Select player…
                            </option>
                            {entry.candidates.map((candidate) => (
                              <option key={candidate.id} value={candidate.id}>
                                {candidate.name} ({candidate.position} · {candidate.club})
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : entry.status === 'inactive' && entry.player ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-muted-foreground line-through">
                            {entry.player.name}
                          </span>
                          <span
                            className={badgeStyles({ tone: 'warning', size: 'xs', caps: false })}
                          >
                            Retired / delisted (skipped)
                          </span>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-muted-foreground">“{entry.rawText}”</span>
                          <span
                            className={badgeStyles({ tone: 'warning', size: 'xs', caps: false })}
                          >
                            Not matched (skipped)
                          </span>
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={() => handleRemoveEntry(team.memberId, idx)}
                        aria-label={`Remove ${entry.player?.name ?? entry.rawText} from ${team.teamName}`}
                        className={buttonStyles({ variant: 'ghost', size: 'sm' })}
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>

      <div className="space-y-3 border-t border-border pt-3">
        {joinedRostersWithPlayers.length > 0 && !anyJoinedTeamOverKeeperCap ? (
          <>
            <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-foreground">
              <input
                type="checkbox"
                checked={applyAsKeepers}
                onChange={(event) => setApplyAsKeepers(event.target.checked)}
                className="size-4 accent-primary"
              />
              <span>
                Lock these players in as each team’s selected keepers (up to {keeperCount} per team)
              </span>
            </label>
            {unclaimedRostersWithPlayers.length > 0 && (
              <p className="text-xs text-muted-foreground">
                Unclaimed teams are saved as staged prior-season rosters and transfer automatically
                when claimed.
              </p>
            )}
          </>
        ) : anyJoinedTeamOverKeeperCap ? (
          <p className="text-xs text-muted-foreground">
            One or more teams have more than {keeperCount}{' '}
            {keeperCount === 1 ? 'player' : 'players'}, so these squads will be saved as eligible
            prior-season rosters for coaches to pick their keepers from.
          </p>
        ) : unclaimedRostersWithPlayers.length > 0 ? (
          <p className="text-xs text-muted-foreground">
            Staged players for unclaimed teams transfer automatically when each coach claims their
            invite.
          </p>
        ) : null}

        {unmatchedCount > 0 && (
          <p role="status" className="text-xs font-medium text-warning-text">
            {unmatchedCount === 1
              ? 'One unmatched row will be skipped when you save.'
              : `${unmatchedCount} unmatched rows will be skipped when you save.`}
          </p>
        )}

        {(unresolvedAmbiguousCount > 0 || duplicateConflictCount > 0) && (
          <p role="note" className="text-xs font-medium text-destructive-text">
            {unresolvedAmbiguousCount > 0
              ? `Choose the right player for ${unresolvedAmbiguousCount} ambiguous ${unresolvedAmbiguousCount === 1 ? 'name' : 'names'} before saving.`
              : `Remove duplicate players assigned to more than one team before saving.`}
          </p>
        )}

        {errorMessage && (
          <p role="alert" className="text-xs font-medium text-destructive-text">
            {errorMessage}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!canSave}
            onClick={() => void handleSaveImport()}
            className={buttonStyles({ variant: 'primary', size: 'sm' })}
          >
            {saving ? 'Saving…' : 'Save imported rosters'}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={onCancel}
            className={buttonStyles({ variant: 'outline', size: 'sm' })}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
