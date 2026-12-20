'use client';

import Link from 'next/link';
import { ArrowLeft, Bot, Play } from 'lucide-react';

import { buttonStyles } from '@/components/ui/controlStyles';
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
  type SavedActiveDraft,
  type SavedMockDraftEntry,
} from './practiceDraftHelpers';

interface PracticeDraftSetupViewProps {
  playerCount: number;
  statsSeason: number | null;
  isAuthenticated: boolean;
  leaguePresets: PracticeLeaguePreset[];
  savedActiveDraft: SavedActiveDraft | null;
  savedHistory: SavedMockDraftEntry[];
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
  onStartDraft: () => void;
}

export function PracticeDraftSetupView({
  playerCount,
  statsSeason,
  isAuthenticated,
  leaguePresets,
  savedActiveDraft,
  savedHistory,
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
  onStartDraft,
}: PracticeDraftSetupViewProps) {
  const activeLimits = customLimits ?? PRACTICE_DRAFT_PRESETS[presetId].positionLimits;

  return (
    <div className="min-h-screen bg-muted text-foreground">
      <div className="mx-auto flex w-full max-w-[980px] flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
        <div>
          <Link
            href="/drafts"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            Back to Draft Hub
          </Link>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
            Practice draft vs bots
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Full 9-category AFL Fantasy mock draft room powered by the live {playerCount}
            -player pool{statsSeason ? ` and ${statsSeason} rankings` : ''}. Includes punt-category
            re-ranking, snake pick train, tier-cliff alerts, live team balance, and report cards.
          </p>
        </div>

        {savedActiveDraft && (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-foreground bg-card px-5 py-4 shadow-sm">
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
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-card px-5 py-4 shadow-sm">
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
          <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold">Import from your league</h2>
                <p className="text-xs text-muted-foreground">
                  Practice with your real league&apos;s exact team count, draft order, and roster
                  limits.
                </p>
              </div>
              {selectedLeagueName && (
                <span className="rounded-full border border-success bg-success-soft px-2.5 py-0.5 text-xs font-semibold text-success">
                  Loaded: {selectedLeagueName}
                </span>
              )}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {leaguePresets.map((league) => (
                <button
                  key={league.leagueId}
                  type="button"
                  onClick={() => onApplyLeaguePreset(league)}
                  className={buttonStyles({
                    variant: selectedLeagueName === league.leagueName ? 'primary' : 'outline',
                  })}
                >
                  {league.leagueName} ({league.teamCount}T · {getTotalRounds(league.positionLimits)}
                  R)
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="rounded-2xl border border-border bg-card p-6 shadow-sm">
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
                      onClick={() => onSelectPreset(id)}
                      className={buttonStyles({
                        variant: selected ? 'primary' : 'outline',
                        className: 'h-auto flex-col items-start p-4 text-left',
                      })}
                    >
                      <span className="font-semibold">{preset.label}</span>
                      <span className="mt-1 text-xs font-normal">{preset.description}</span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <fieldset>
              <legend className="text-sm font-semibold">League size</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {TEAM_COUNT_OPTIONS.map((count) => (
                  <button
                    key={count}
                    type="button"
                    onClick={() => onSelectTeamCount(count)}
                    className={buttonStyles({
                      variant: teamCount === count ? 'primary' : 'outline',
                    })}
                  >
                    {count} teams
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset>
              <legend className="text-sm font-semibold">Draft order</legend>
              <div className="mt-2 flex gap-2">
                {(['SNAKE', 'LINEAR'] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => onSelectFormat(option)}
                    className={buttonStyles({
                      variant: format === option ? 'primary' : 'outline',
                    })}
                  >
                    {option === 'SNAKE' ? 'Snake' : 'Linear'}
                  </button>
                ))}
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
                className="mt-2 w-full rounded-lg border border-border bg-card px-3 py-2 text-sm text-foreground"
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
                {TIMER_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => onSelectPickSeconds(option.value)}
                    className={buttonStyles({
                      variant: pickSeconds === option.value ? 'primary' : 'outline',
                    })}
                  >
                    {option.label}
                  </button>
                ))}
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
                ).map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => onSelectBotSpeed(option.id)}
                    className={buttonStyles({
                      variant: botSpeed === option.id ? 'primary' : 'outline',
                    })}
                  >
                    {option.label}
                  </button>
                ))}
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
          <section className="rounded-2xl border border-border bg-card p-5 shadow-sm">
            <h2 className="text-sm font-semibold">Recent practice drafts</h2>
            <ul className="mt-3 divide-y divide-border text-xs">
              {savedHistory.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="inline-flex size-8 items-center justify-center rounded-lg bg-foreground text-xs font-bold text-background">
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
                  <span className="text-muted-foreground">{item.savedAt}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
