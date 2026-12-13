'use client';

import { Plus, Trash2 } from 'lucide-react';
import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import { buttonStyles, fieldStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import type { CompetitionSnapshot } from './competitionSettingsModel';
import type { CompetitionSettingsState } from './useCompetitionSettings';

/** "QUALIFYING_FINAL_1" reads as "Qualifying final 1". */
function sentenceCase(key: string): string {
  const words = key.replaceAll('_', ' ').toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Per-round fixture list where the commissioner adds, edits and deletes matchups. */
export function CompetitionFixtureEditor({
  settings,
  snapshot,
}: {
  settings: CompetitionSettingsState;
  snapshot: CompetitionSnapshot;
}) {
  const { isSaving, fixtureDrafts, setFixtureDrafts, canManage, saveFixture, deleteFixture } =
    settings;
  const { confirm, dialog } = useConfirmDialog();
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
      <div className="mt-4 divide-y divide-border border-y border-border">
        {snapshot.rounds.map((competitionRound) => {
          if (competitionRound.status === 'NO_MATCHUP') {
            return (
              <div key={competitionRound.id} className="px-3 py-4">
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
            <section key={competitionRound.id} className="px-3 py-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h5 className="font-semibold text-foreground">
                  Round {competitionRound.round}
                  {competitionRound.aflRound ? ` · AFL Round ${competitionRound.aflRound}` : ''}
                </h5>
                <span className="text-xs font-semibold uppercase">{competitionRound.phase}</span>
              </div>
              <div className="mt-3 space-y-3">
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

                  return (
                    <fieldset
                      key={key}
                      className="grid min-w-0 gap-2 border-0 p-0 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end"
                    >
                      <legend className="sr-only">
                        Round {competitionRound.round}, {label.toLowerCase()}
                      </legend>
                      <label className="flex flex-col gap-1 font-medium text-foreground">
                        Home team
                        <select
                          value={draft.homeMemberId}
                          disabled={isSaving}
                          onChange={(event) =>
                            setFixtureDrafts((current) => ({
                              ...current,
                              [key]: {
                                ...draft,
                                homeMemberId: event.target.value,
                                byeMemberId: event.target.value ? '' : draft.byeMemberId,
                              },
                            }))
                          }
                          className={fieldStyles()}
                        >
                          <option value="">Unassigned</option>
                          {snapshot.teams.map((team) => (
                            <option key={team.id} value={team.id}>
                              {team.teamName}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="flex flex-col gap-1 font-medium text-foreground">
                        Away team
                        <select
                          value={draft.awayMemberId}
                          disabled={isSaving}
                          onChange={(event) =>
                            setFixtureDrafts((current) => ({
                              ...current,
                              [key]: {
                                ...draft,
                                awayMemberId: event.target.value,
                                byeMemberId: event.target.value ? '' : draft.byeMemberId,
                              },
                            }))
                          }
                          className={fieldStyles()}
                        >
                          <option value="">Unassigned</option>
                          {snapshot.teams.map((team) => (
                            <option key={team.id} value={team.id}>
                              {team.teamName}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="flex flex-col gap-1 font-medium text-foreground">
                        Bye team
                        <select
                          value={draft.byeMemberId}
                          disabled={isSaving}
                          onChange={(event) =>
                            setFixtureDrafts((current) => ({
                              ...current,
                              [key]: {
                                ...draft,
                                byeMemberId: event.target.value,
                                homeMemberId: event.target.value ? '' : draft.homeMemberId,
                                awayMemberId: event.target.value ? '' : draft.awayMemberId,
                              },
                            }))
                          }
                          className={fieldStyles()}
                        >
                          <option value="">Not a bye</option>
                          {snapshot.teams.map((team) => (
                            <option key={team.id} value={team.id}>
                              {team.teamName}
                            </option>
                          ))}
                        </select>
                      </label>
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
