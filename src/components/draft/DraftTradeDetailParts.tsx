import { badgeStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import type { AflTradeStatlyClubGrade } from '@/server/aflTradeIntelligence/valuation/statlyGradePolicy';

export function StatlyGradeValue({ grade }: { grade: AflTradeStatlyClubGrade | null }) {
  if (!grade?.grade) {
    return (
      <span className="text-sm text-muted-foreground">
        <span aria-hidden="true">—</span>
        <span className="sr-only">Grade not available</span>
      </span>
    );
  }

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <span
        className={cn(
          badgeStyles({ tone: 'brand', size: 'sm' }),
          'min-w-10 justify-center font-semibold'
        )}
        aria-label={`Grade ${grade.grade}`}
      >
        {grade.grade}
      </span>
      {grade.state === 'provisional' ? (
        <span className="text-xs font-medium text-muted-foreground">Provisional</span>
      ) : null}
    </span>
  );
}

export function TradeModuleAccent({ tone }: { tone: 'summary' | 'parties' | 'receives' }) {
  const gradient =
    tone === 'summary'
      ? 'bg-linear-to-r from-primary/70 via-secondary/60 to-primary/70'
      : tone === 'parties'
        ? 'bg-linear-to-r from-foreground/28 via-foreground/12 to-foreground/28'
        : 'bg-linear-to-r from-secondary/55 via-secondary/30 to-secondary/55';

  return (
    <div
      className={`pointer-events-none absolute inset-x-0 top-0 z-1 h-0.5 ${gradient}`}
      aria-hidden="true"
    />
  );
}

export function TradeModuleHeader({
  step,
  eyebrow,
  titleId,
  title,
  description,
  pad,
  eyebrowClass,
  isInline,
  titleAs = 'section',
}: {
  step: 1 | 2 | 3;
  eyebrow: string;
  /** Required when `titleAs` is `section` (Parties / Receives). */
  titleId?: string;
  title: string;
  description: string;
  pad: string;
  eyebrowClass: string;
  isInline: boolean;
  /** `lead` = styled paragraph (Summary); keeps a single h2 for the trade title below. */
  titleAs?: 'section' | 'lead';
}) {
  const titleClass = `mt-1 font-semibold text-foreground ${isInline ? 'text-base' : 'text-lg'}`;

  return (
    <div className={`flex gap-3 border-b border-border bg-muted/50 ${pad}`}>
      <div className="flex shrink-0 flex-col pt-0.5" aria-hidden="true">
        <span className="flex h-9 w-9 items-center justify-center border-2 border-border bg-background text-sm font-bold tabular-nums text-foreground/80">
          {step}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <p className={eyebrowClass}>{eyebrow}</p>
        {titleAs === 'section' ? (
          <h3 id={titleId} className={titleClass}>
            {title}
          </h3>
        ) : (
          <p className={`${titleClass} text-foreground/90`}>{title}</p>
        )}
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{description}</p>
      </div>
    </div>
  );
}
