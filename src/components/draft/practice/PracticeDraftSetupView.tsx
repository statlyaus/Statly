'use client';

import type { ReactElement } from 'react';
import Link from 'next/link';
import { ArrowLeft, Bot, Play } from 'lucide-react';

import {
  badgeStyles,
  buttonStyles,
  chipStyles,
  fieldStyles,
  textLinkStyles,
} from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import {
  getTotalRounds,
  PRACTICE_DRAFT_PRESETS,
  type PracticeBotSpeed,
  type PracticeDraftFormat,
  type PracticeDraftPresetId,
  type PracticeLeaguePreset,
} from '@/lib/draft/practiceDraftEngine';
import type { DraftPositionLimits } from '@/lib/draftSettings';
import {
  formatOverall,
  TEAM_COUNT_OPTIONS,
  TIMER_OPTIONS,
  type SavedMockDraftEntry,
  type SavedPracticeDraft,
} from './practiceDraftHelpers';

interface PracticeDraftSetupViewProps {
  playerCount: number;
  statsSeason: number | null;
  isAuthenticated: boolean;
  leaguePresets: PracticeLeaguePreset[];
  savedActiveDraft: SavedPracticeDraft | null;
  savedHistory: SavedMockDraftEntry[];
  /** The recent draft kept in full, whose report can be opened. */
  finishedDraftId: string | null;
  teamCount: number;
  userSlotChoice: number | 'RANDOM';
  format: PracticeDraftFormat;
  presetId: PracticeDraftPresetId;
  customLimits: DraftPositionLimits | null;
  selectedLeagueName: string | null;
  pickSeconds: number;
  botSpeed: PracticeBotSpeed;
  onSelectPreset: (id: PracticeDraftPresetId) => void;
  onApplyLeaguePreset: (league: PracticeLeaguePreset) => void;
  onSelectTeamCount: (count: number) => void;
  onSelectUserSlotChoice: (choice: number | 'RANDOM') => void;
  onSelectFormat: (format: PracticeDraftFormat) => void;
  onSelectPickSeconds: (seconds: number) => void;
  onSelectBotSpeed: (speed: PracticeBotSpeed) => void;
  onResumeSavedDraft: () => void;
  onDiscardSavedDraft: () => void;
  onOpenFinishedDraft: () => void;
  onStartDraft: () => void;
}

export function PracticeDraftSetupView({
  playerCount,
  statsSeason,
  isAuthenticated,
  leaguePresets,
  savedActiveDraft,
  savedHistory,
  finishedDraftId,
  teamCount,
  userSlotChoice,
  format,
  presetId,
  customLimits,
  selectedLeagueName,
  pickSeconds,
  botSpeed,
  onSelectPreset,
  onApplyLeaguePreset,
  onSelectTeamCount,
  onSelectUserSlotChoice,
  onSelectFormat,
  onSelectPickSeconds,
  onSelectBotSpeed,
  onResumeSavedDraft,
  onDiscardSavedDraft,
  onOpenFinishedDraft,
  onStartDraft,
}: PracticeDraftSetupViewProps): ReactElement {
  // A league loaded from your own list can be a size the usual choices leave out.
  const teamCountOptions = [...new Set([...TEAM_COUNT_OPTIONS, teamCount])].sort((a, b) => a - b);
  const activeLimits = customLimits ?? PRACTICE_DRAFT_PRESETS[presetId].positionLimits;

  return (
    <div className="min-h-screen bg-muted text-foreground">
      <div className="mx-auto flex w-full max-w-[980px] flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
        <div>
          <Link
            href="/drafts"
            className={cn(textLinkStyles, 'inline-flex items-center gap-1.5 text-sm')}
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back to Draft Hub
          </Link>
          <h1 className="heading-page mt-2">Practice draft vs bots</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Full AFL Fantasy mock draft room powered by the live {playerCount}
            -player pool{statsSeason ? ` and ${statsSeason} rankings` : ''}. Includes punt-category
            re-ranking, snake pick train, tier-cliff alerts, live team balance, and report cards.
          </p>
        </div>

        {savedActiveDraft && (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-cut border border-border bg-card px-5 py-4">
            <div className="text-sm">
              <span className="font-semibold">Resume draft in progress.</span>{' '}
              <span className="text-muted-foreground">
                Pick #{savedActiveDraft.draftState.currentPickNumber} of{' '}
                {savedActiveDraft.draftState.totalPicks} (
                {savedActiveDraft.draftState.config.teamCount} teams,{' '}
                {savedActiveDraft.draftState.config.format.toLowerCase()}).
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onDiscardSavedDraft}
                className={buttonStyles({ variant: 'outline', size: 'sm' })}
              >
                Discard
              </button>
              <button
                type="button"
                onClick={onResumeSavedDraft}
                className={buttonStyles({ variant: 'primary', size: 'sm' })}
              >
                <Play className="size-3.5" aria-hidden="true" />
                Resume draft
              </button>
            </div>
          </section>
        )}

        {!isAuthenticated && (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-cut border border-border bg-card px-5 py-4">
            <div className="text-sm">
              <span className="font-semibold">Practising as a guest.</span>{' '}
              <span className="text-muted-foreground">
                Sign in to import your league&apos;s exact settings or start a real league with
                mates.
              </span>
            </div>
            <Link
              href={`/login?next=${encodeURIComponent('/drafts/practice')}`}
              className={buttonStyles({ variant: 'primary', size: 'sm' })}
            >
              Sign in / Create account
            </Link>
          </section>
        )}

        {leaguePresets.length > 0 && (
          <section className="rounded-cut border border-border bg-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold">Import from your league</h2>
                <p className="text-xs text-muted-foreground">
                  Practise with your league&apos;s own team count, draft order, roster limits and
                  scoring categories.
                </p>
              </div>
              {selectedLeagueName && (
                <span className={badgeStyles({ tone: 'brand', size: 'md', caps: false })}>
                  Loaded: {selectedLeagueName}
                </span>
              )}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {leaguePresets.map((league) => {
                const picked = selectedLeagueName === league.leagueName;
                return (
                  <button
                    key={league.leagueId}
                    type="button"
                    aria-pressed={picked}
                    onClick={() => onApplyLeaguePreset(league)}
                    className={chipStyles({ picked })}
                  >
                    {league.leagueName} ({league.teamCount} teams ·{' '}
                    {getTotalRounds(league.positionLimits)} rounds
                    {league.categories ? ` · ${league.categories.length} categories` : ''})
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <section className="rounded-cut border border-border bg-card p-6">
          <div className="grid gap-6 md:grid-cols-2">
            <fieldset className="md:col-span-2">
              <legend className="text-sm font-semibold">Draft length &amp; roster spots</legend>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                {(Object.keys(PRACTICE_DRAFT_PRESETS) as PracticeDraftPresetId[]).map((id) => {
                  const preset = PRACTICE_DRAFT_PRESETS[id];
                  const selected = !customLimits && presetId === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onSelectPreset(id)}
                      className={cn(
                        chipStyles({ picked: selected }),
                        'h-auto flex-col items-start gap-1 p-4 text-left'
                      )}
                    >
                      <span className="font-display font-bold">{preset.label}</span>
                      <span className="font-sans text-xs font-normal opacity-80">
                        {preset.description}
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <fieldset>
              <legend className="text-sm font-semibold">League size</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {teamCountOptions.map((count) => {
                  const picked = teamCount === count;
                  return (
                    <button
                      key={count}
                      type="button"
                      aria-pressed={picked}
                      onClick={() => onSelectTeamCount(count)}
                      className={chipStyles({ picked })}
                    >
                      {count} teams
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <fieldset>
              <legend className="text-sm font-semibold">Draft order</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {(['SNAKE', 'LINEAR'] as const).map((option) => {
                  const picked = format === option;
                  return (
                    <button
                      key={option}
                      type="button"
                      aria-pressed={picked}
                      onClick={() => onSelectFormat(option)}
                      className={chipStyles({ picked })}
                    >
                      {option === 'SNAKE' ? 'Snake' : 'Linear'}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <div>
              <label htmlFor="practice-draft-slot" className="block text-sm font-semibold">
                Your draft position
              </label>
              <select
                id="practice-draft-slot"
                value={String(userSlotChoice)}
                onChange={(event) => {
                  const value = event.target.value;
                  onSelectUserSlotChoice(value === 'RANDOM' ? 'RANDOM' : Number(value));
                }}
                className={cn(fieldStyles(), 'mt-2')}
              >
                <option value="RANDOM">Random pick slot (1–{teamCount})</option>
                {Array.from({ length: teamCount }, (_, i) => i + 1).map((slot) => (
                  <option key={slot} value={String(slot)}>
                    Pick #{slot}
                  </option>
                ))}
              </select>
            </div>

            <fieldset>
              <legend className="text-sm font-semibold">Your pick clock</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {TIMER_OPTIONS.map((option) => {
                  const picked = pickSeconds === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={picked}
                      onClick={() => onSelectPickSeconds(option.value)}
                      className={chipStyles({ picked })}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <fieldset className="md:col-span-2">
              <legend className="text-sm font-semibold">Bot pick pace</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {(
                  [
                    { id: 'INSTANT', label: 'Instant' },
                    { id: 'FAST', label: 'Fast (0.3s)' },
                    { id: 'REALISTIC', label: 'Realistic (1s)' },
                  ] as const
                ).map((option) => {
                  const picked = botSpeed === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={picked}
                      onClick={() => onSelectBotSpeed(option.id)}
                      className={chipStyles({ picked })}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
            <div className="text-xs text-muted-foreground">
              {teamCount} teams × {getTotalRounds(activeLimits)} rounds ={' '}
              <span className="font-semibold text-foreground">
                {teamCount * getTotalRounds(activeLimits)} total picks
              </span>{' '}
              ({activeLimits.DEF} DEF · {activeLimits.MID} MID · {activeLimits.RUC} RUC ·{' '}
              {activeLimits.FWD} FWD · {activeLimits.BENCH} BENCH)
            </div>
            <button
              type="button"
              onClick={onStartDraft}
              disabled={playerCount === 0}
              className={buttonStyles({ variant: 'primary' })}
            >
              <Bot className="size-4" aria-hidden="true" />
              Start practice draft
            </button>
          </div>
        </section>

        {savedHistory.length > 0 && (
          <section className="rounded-cut border border-border bg-card p-5">
            <h2 className="text-sm font-semibold">Recent practice drafts</h2>
            <ul className="mt-3 divide-y divide-border text-xs">
              {savedHistory.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="inline-flex size-8 items-center justify-center rounded-cut bg-foreground text-xs font-bold text-background">
                      {item.grade}
                    </span>
                    <div>
                      <div className="font-semibold text-foreground">
                        #{item.rank} of {item.teamCount} ({item.format}, {item.rounds}R · Total Z{' '}
                        {formatOverall(item.totalZ)})
                      </div>
                      <div className="text-muted-foreground">
                        Top picks: {item.topPicks.join(', ')}
                        {item.punts.length > 0 ? ` · Punted: ${item.punts.join(', ')}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-muted-foreground">{item.savedAt}</span>
                    {item.id === finishedDraftId ? (
                      <button
                        type="button"
                        onClick={onOpenFinishedDraft}
                        className={buttonStyles({ size: 'sm', className: 'max-md:min-h-11' })}
                      >
                        Open report
                      </button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
