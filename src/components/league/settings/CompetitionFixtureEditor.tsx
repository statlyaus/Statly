'use client';

import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import { buttonStyles, fieldStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import { CompetitionResultMessage } from './CompetitionResultMessage';
import { findFixtureSwap, type CompetitionSnapshot } from './competitionSettingsModel';
import type { CompetitionSettingsState } from './useCompetitionSettings';

/** "QUALIFYING_FINAL_1" reads as "Qualifying final 1". */
function sentenceCase(key: string): string {
  const words = key.replaceAll('_', ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function TeamSelect({
  label,
  emptyLabel,
  teams,
  value,
  disabled,
  onChange,
}: {
  label: string;
  emptyLabel: string;
  teams: CompetitionSnapshot['teams'];
  value: string;
  disabled: boolean;
  onChange: (memberId: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1 font-medium text-foreground">
      {label}
      <select
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className={fieldStyles()}
      >
        <option value="">{emptyLabel}</option>
        {teams.map((team) => (
          <option key={team.id} value={team.id}>
            {team.teamName}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Per-round fixture list where the commissioner adds, edits and deletes matchups. */
export function CompetitionFixtureEditor({
  settings,
  snapshot,
}: {
  settings: CompetitionSettingsState;
  snapshot: CompetitionSnapshot;
}) {
  const {
    isSaving,
    fixtureDrafts,
    editFixture,
    canManage,
    result,
    saveFixture,
    swapTeams,
    deleteFixture,
  } = settings;
  const { confirm, dialog } = useConfirmDialog();
  // A phone shows one round, starting at the first still to be finalised. The rest are only hidden,
  // so an unsaved change to another round is kept.
  const [pickedRoundId, setPickedRoundId] = useState<string | null>(null);
  const phoneRoundId = (
    snapshot.rounds.find(({ id }) => id === pickedRoundId) ??
    snapshot.rounds.find(({ status }) => status !== 'FINAL') ??
    snapshot.rounds.at(-1)
  )?.id;
  const teamName = (memberId: string) =>
    snapshot.teams.find((team) => team.id === memberId)?.teamName ?? 'To be decided';

  async function handleDeleteFixture(
    round: number,
    matchupId: string,
    fixtureLabel: string
  ): Promise<void> {
    const confirmed = await confirm({
      title: `Delete ${fixtureLabel.toLowerCase()} from Round ${round}?`,
      description: `This removes the ${fixtureLabel.toLowerCase()} from Round ${round} and cannot be undone.`,
      confirmLabel: 'Delete fixture',
      tone: 'danger',
    });
    if (!confirmed) return;
    await deleteFixture(round, matchupId);
  }

  return (
    <div className="border-t border-border pt-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h4 className="font-semibold text-foreground">Fixtures</h4>
          <p className="mt-1">
            Inspect every published round. Commissioners can add, replace, and remove regular-season
            fixtures before finalisation. Finals participants advance automatically from results.
          </p>
        </div>
      </div>
      <label className="mt-4 flex flex-col gap-2 font-medium text-foreground md:hidden">
        Round
        <select
          value={phoneRoundId}
          onChange={(event) => setPickedRoundId(event.target.value)}
          className={fieldStyles()}
        >
          {snapshot.rounds.map((competitionRound) => (
            <option key={competitionRound.id} value={competitionRound.id}>
              Round {competitionRound.round}
              {competitionRound.aflRound ? ` · AFL Round ${competitionRound.aflRound}` : ''}
            </option>
          ))}
        </select>
      </label>
      <div className="mt-4 divide-y divide-border border-y border-border max-md:divide-y-0 max-md:border-y-0">
        {snapshot.rounds.map((competitionRound) => {
          const roundClass = cn(
            'px-3 py-4 max-md:px-0 max-md:py-0',
            competitionRound.id !== phoneRoundId && 'max-md:hidden'
          );
          if (competitionRound.status === 'NO_MATCHUP') {
            return (
              <div key={competitionRound.id} className={roundClass}>
                <p className="font-semibold text-foreground">
                  Round {competitionRound.round}: no matchup week
                </p>
              </div>
            );
          }

          const isRoundReadOnly = competitionRound.status === 'FINAL';
          const rows = [
            ...competitionRound.matchups.map((matchup) => ({
              key: matchup.id,
              matchup,
            })),
            ...(canManage && !isRoundReadOnly && competitionRound.phase === 'REGULAR'
              ? [
                  {
                    key: `new-${competitionRound.round}`,
                    matchup: null,
                  },
                ]
              : []),
          ];

          return (
            <section key={competitionRound.id} className={roundClass}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h5 className="font-semibold text-foreground">
                  Round {competitionRound.round}
                  {competitionRound.aflRound ? ` · AFL Round ${competitionRound.aflRound}` : ''}
                </h5>
                <span className="text-xs font-semibold uppercase">{competitionRound.phase}</span>
              </div>
              <div className="mt-3 space-y-3">
                <CompetitionResultMessage at={`round-${competitionRound.round}`} result={result} />
                {rows.map(({ key, matchup }) => {
                  const draft = fixtureDrafts[key];
                  if (!draft) return null;
                  const label = matchup?.bracketKey
                    ? sentenceCase(matchup.bracketKey)
                    : matchup
                      ? 'Fixture'
                      : 'New fixture';

                  // Fixtures this person cannot change (not the commissioner, a finalised round, or a
                  // finals slot filled from results) read as text, not as switched-off menus.
                  const editable = canManage && !isRoundReadOnly && !matchup?.bracketKey;
                  if (!editable) {
                    return (
                      <p key={key} className="text-sm text-foreground">
                        <span className="font-medium">{label}: </span>
                        {draft.byeMemberId
                          ? `${teamName(draft.byeMemberId)} has the bye`
                          : `${teamName(draft.homeMemberId)} v ${teamName(draft.awayMemberId)}`}
                      </p>
                    );
                  }

                  const swap = result?.isError ? findFixtureSwap(competitionRound, draft) : null;
                  return (
                    <fieldset
                      key={key}
                      className="grid min-w-0 gap-2 border-0 p-0 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end"
                    >
                      <legend className="sr-only">
                        Round {competitionRound.round}, {label.toLowerCase()}
                      </legend>
                      <TeamSelect
                        label="Home team"
                        emptyLabel="Unassigned"
                        teams={snapshot.teams}
                        value={draft.homeMemberId}
                        disabled={isSaving}
                        onChange={(homeMemberId) =>
                          editFixture(key, {
                            homeMemberId,
                            ...(homeMemberId && { byeMemberId: '' }),
                          })
                        }
                      />
                      <TeamSelect
                        label="Away team"
                        emptyLabel="Unassigned"
                        teams={snapshot.teams}
                        value={draft.awayMemberId}
                        disabled={isSaving}
                        onChange={(awayMemberId) =>
                          editFixture(key, {
                            awayMemberId,
                            ...(awayMemberId && { byeMemberId: '' }),
                          })
                        }
                      />
                      <TeamSelect
                        label="Bye team"
                        emptyLabel="Not a bye"
                        teams={snapshot.teams}
                        value={draft.byeMemberId}
                        disabled={isSaving}
                        onChange={(byeMemberId) =>
                          editFixture(key, {
                            byeMemberId,
                            ...(byeMemberId && { homeMemberId: '', awayMemberId: '' }),
                          })
                        }
                      />
                      <div className="flex min-h-11 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void saveFixture(competitionRound.round, key)}
                          disabled={
                            isSaving ||
                            (!draft.byeMemberId && (!draft.homeMemberId || !draft.awayMemberId))
                          }
                          className={buttonStyles({ variant: 'primary' })}
                        >
                          {matchup ? null : <Plus aria-hidden="true" className="size-5" />}
                          {matchup ? 'Save fixture' : 'Add fixture'}
                        </button>
                        {matchup ? (
                          <button
                            type="button"
                            aria-label={`Delete ${label} from round ${competitionRound.round}`}
                            title="Delete fixture"
                            onClick={() =>
                              void handleDeleteFixture(competitionRound.round, matchup.id, label)
                            }
                            disabled={isSaving}
                            className={cn(buttonStyles(), 'size-11 px-0')}
                          >
                            <Trash2 aria-hidden="true" className="size-5" />
                          </button>
                        ) : null}
                      </div>
                      <div className="empty:hidden md:col-span-4">
                        <CompetitionResultMessage at={key} result={result}>
                          {matchup && swap ? (
                            <button
                              type="button"
                              onClick={() =>
                                void swapTeams(competitionRound.round, matchup.id, swap)
                              }
                              disabled={isSaving}
                              className={cn(buttonStyles(), 'h-auto min-h-11 whitespace-normal')}
                            >
                              Swap {teamName(swap.outgoingMemberId)} and{' '}
                              {teamName(swap.incomingMemberId)}
                            </button>
                          ) : null}
                        </CompetitionResultMessage>
                      </div>
                    </fieldset>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
      {dialog}
    </div>
  );
}
