'use client';

import type { ReactElement } from 'react';
import { ArrowLeft, Check, Copy, LayoutGrid, RotateCcw, Trophy } from 'lucide-react';

import PracticeDraftBoardModal from '@/components/draft/PracticeDraftBoardModal';
import { SketchClub } from '@/components/ui/SketchClub';
import { buttonStyles } from '@/components/ui/controlStyles';
import {
  BOT_PERSONALITY_LABELS,
  buildPracticeDraftReportCard,
  buildPracticeDraftSummary,
  practiceCategoriesOf,
  type PracticeCategoryKey,
  type PracticeDraftState,
  type PracticeDraftTeam,
} from '@/lib/draft/practiceDraftEngine';
import { formatOverall } from './practiceDraftHelpers';

interface PracticeDraftReportCardProps {
  draftState: PracticeDraftState;
  userTeam: PracticeDraftTeam | null;
  puntedCategories: PracticeCategoryKey[];
  boardOpen: boolean;
  copiedRecap: boolean;
  onOpenBoard: () => void;
  onCloseBoard: () => void;
  onCopiedRecapChange: (copied: boolean) => void;
  onStartDraft: () => void;
  onBackToSetup: () => void;
}

export function PracticeDraftReportCard({
  draftState,
  userTeam,
  puntedCategories,
  boardOpen,
  copiedRecap,
  onOpenBoard,
  onCloseBoard,
  onCopiedRecapChange,
  onStartDraft,
  onBackToSetup,
}: PracticeDraftReportCardProps): ReactElement {
  const summaries = buildPracticeDraftSummary(draftState);
  const reportCard = buildPracticeDraftReportCard(draftState);
  const userSummary = summaries.find((item) => item.isUser);
  const categories = practiceCategoriesOf(draftState.config);

  const handleCopyRecap = () => {
    const lines = [
      `Statly AFL Fantasy Practice Draft (${draftState.config.teamCount} teams, ${draftState.config.format})`,
      `Grade: ${reportCard?.grade ?? '—'} (Rank #${userSummary?.rank ?? '—'} of ${summaries.length})`,
      ...(puntedCategories.length > 0
        ? [
            `Punted: ${puntedCategories
              .map((k) => categories.find((c) => c.key === k)?.short ?? k)
              .join(', ')}`,
          ]
        : []),
      '',
      'My Squad:',
      ...(userTeam?.picks ?? []).map(
        (p) =>
          `R${p.round}.${p.pickInRound} (#${p.pickNumber}) ${p.player.name} (${p.player.club} - ${p.player.position}) Z: ${formatOverall(p.player.overall)}`
      ),
    ];
    void navigator.clipboard?.writeText(lines.join('\n'));
    onCopiedRecapChange(true);
    window.setTimeout(() => onCopiedRecapChange(false), 2000);
  };

  return (
    <div className="min-h-screen bg-muted text-foreground">
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-4 py-6 sm:px-6 lg:px-8">
        <header className="flex flex-col gap-4 rounded-cut border border-border bg-card p-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex size-16 shrink-0 items-center justify-center rounded-cut bg-foreground font-display text-2xl font-black text-background">
              {reportCard?.grade ?? '—'}
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                <Trophy className="size-3.5" aria-hidden="true" />
                Draft Report Card · {draftState.config.teamCount}-Team {draftState.config.format}
              </div>
              <h1 className="heading-page mt-0.5">
                {userSummary
                  ? `Ranked #${userSummary.rank} of ${summaries.length} (${formatOverall(userSummary.totalOverall)} Total Z)`
                  : 'Draft complete'}
              </h1>
              {reportCard && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Strongest:{' '}
                  <span className="font-semibold text-foreground">
                    {reportCard.strongest.map((c) => `${c.short} (#${c.rank})`).join(', ')}
                  </span>{' '}
                  · Needs work:{' '}
                  <span className="font-semibold text-foreground">
                    {reportCard.weakest.map((c) => `${c.short} (#${c.rank})`).join(', ')}
                  </span>
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={onBackToSetup} className={buttonStyles()}>
              <ArrowLeft className="size-4" aria-hidden="true" />
              Back to setup
            </button>
            <button type="button" onClick={onOpenBoard} className={buttonStyles()}>
              <LayoutGrid className="size-4" aria-hidden="true" />
              Full board
            </button>
            <button type="button" onClick={handleCopyRecap} className={buttonStyles()}>
              {copiedRecap ? (
                <>
                  <Check className="size-4" aria-hidden="true" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="size-4" aria-hidden="true" />
                  Copy recap
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onStartDraft}
              className={buttonStyles({ variant: 'primary' })}
            >
              <RotateCcw className="size-4" aria-hidden="true" />
              Draft again
            </button>
          </div>
        </header>

        {reportCard && (
          <section className="rounded-cut border border-border bg-card p-5">
            <h2 className="heading-card">Your league rank in each category</h2>
            <div className="mt-3 grid grid-cols-3 gap-2.5 sm:grid-cols-9">
              {reportCard.categoryRanks.map((cat) => {
                const isTop = cat.rank <= Math.ceil(reportCard.teamCount / 3);
                const isBottom = cat.rank >= reportCard.teamCount - 1;
                return (
                  <div
                    key={cat.key}
                    className={`rounded-cut border p-2.5 text-center ${
                      isTop
                        ? 'border-success bg-success-soft'
                        : isBottom
                          ? 'border-warning bg-warning-soft'
                          : 'border-border bg-muted'
                    }`}
                  >
                    <div className="text-xs font-semibold text-muted-foreground">{cat.short}</div>
                    <div className="mt-0.5 text-lg font-bold tabular-nums">#{cat.rank}</div>
                    <div className="text-xs tabular-nums text-muted-foreground">
                      {formatOverall(cat.totalZ)}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-cut border border-border bg-card p-5">
            <h2 className="heading-card">League draft leaderboard</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border text-xs text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-3">#</th>
                    <th className="py-2 pr-3">Team</th>
                    <th className="py-2 pr-3">Total Z</th>
                    <th className="py-2">Biggest steal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {summaries.map((item) => (
                    <tr key={item.teamId} className={item.isUser ? 'ground-sun font-semibold' : ''}>
                      <td className="py-2.5 pr-3">#{item.rank}</td>
                      <td className="py-2.5 pr-3">
                        <div>{item.teamName}</div>
                        {item.personality && (
                          <div className="text-xs font-normal text-muted-foreground">
                            {BOT_PERSONALITY_LABELS[item.personality]}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 tabular-nums">
                        {formatOverall(item.totalOverall)}
                      </td>
                      <td className="py-2.5 text-xs text-muted-foreground">
                        {item.bestValuePick
                          ? `${item.bestValuePick.player.name} (#${item.bestValuePick.pickNumber})`
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-cut border border-border bg-card p-5">
            <h2 className="heading-card">Your drafted squad</h2>
            <ul className="mt-3 divide-y divide-border text-sm">
              {(userTeam?.picks ?? []).map((pick) => (
                <li key={pick.pickNumber} className="flex items-center justify-between py-2">
                  <div className="flex items-center gap-2">
                    <span className="w-10 text-xs tabular-nums text-muted-foreground">
                      R{pick.round}.{pick.pickInRound}
                    </span>
                    <SketchClub club={pick.player.club} />
                    <span className="font-medium">{pick.player.name}</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="rounded bg-muted px-2 py-0.5 font-semibold">
                      {pick.player.position}
                    </span>
                    <span className="w-12 text-right font-semibold tabular-nums">
                      {formatOverall(pick.player.overall)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>

      {boardOpen && <PracticeDraftBoardModal state={draftState} onClose={onCloseBoard} />}
    </div>
  );
}
