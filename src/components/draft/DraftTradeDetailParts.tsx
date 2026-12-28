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
  /** `lead` = styled paragraph (Summary); keeps a single h2 for the trade title below. */
  titleAs?: 'section' | 'lead';
}) {
  const titleClass = 'mt-1 font-display text-sm font-bold text-foreground';

  return (
    <div className={`flex gap-3 border-b border-border bg-muted/50 ${pad}`}>
      <div className="flex shrink-0 flex-col pt-0.5" aria-hidden="true">
        <span className="flex h-9 w-9 items-center justify-center border-2 border-border bg-background text-sm font-bold tabular-nums text-muted-foreground">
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
          <p className={titleClass}>{title}</p>
        )}
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{description}</p>
      </div>
    </div>
  );
}
