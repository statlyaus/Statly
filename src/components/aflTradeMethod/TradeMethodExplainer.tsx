'use client';

import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

import { buttonStyles, chipStyles } from '@/components/ui/controlStyles';

import { DAWSON_SEASONS } from './dawsonExample';
import { StepVisual } from './ExplainerVisuals';
import { REFERENCES, STAGES, STEPS } from './explainerSteps';

/*
 * "How Statly values trades" (/afl/trades/method, owner 2026-11-20): a click-through story that
 * follows Jordan Dawson through PAV to his trade's value line. Like a slide, it is laid out once at a
 * fixed size and scaled to fit the screen below the site header, so nothing scrolls. Phones get the
 * stacked layout, which scrolls with the page.
 */

const DESIGN_W = 1180;
const DESIGN_H = 880;
const PHONE_MAX = 768;
/** Below this the slide's text is too small to read, so short screens get the stacked layout too. */
const MIN_SCALE = 0.6;

/**
 * `stacked` is null until measured: the server render and first paint use the md breakpoint, so
 * phones get the stacked layout without JavaScript.
 */
function useFitToScreen() {
  const ref = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState<{ scale: number; stacked: boolean | null }>({
    scale: 1,
    stacked: null,
  });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const header = el.getBoundingClientRect().top + window.scrollY;
      const scale = Math.min(
        1.25,
        (el.clientWidth - 32) / DESIGN_W,
        (window.innerHeight - header - 24) / DESIGN_H
      );
      const stacked = window.innerWidth < PHONE_MAX || scale < MIN_SCALE;
      setFit({ stacked, scale: stacked ? 1 : scale });
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);
  return { ref, ...fit };
}

/** Turns [1] markers in copy into superscript citation numbers linking to the references. */
function cite(text: string): ReactNode {
  return text.split(/((?:\[\d\])+)/u).map((part, i) => {
    const nums = [...part.matchAll(/\[(\d)\]/gu)].map((m) => m[1]);
    if (nums.length === 0 || part.replace(/\[\d\]/gu, '') !== '') return part;
    return (
      <sup key={i} className="ml-0.5 font-display text-[0.6875rem] font-bold text-primary">
        {nums.map((n, j) => (
          <Fragment key={n}>
            {j > 0 && ','}
            {/* A 24px hit area around the small number, without moving the text (UI audit,
                2026-12-03). */}
            <a
              href={`#ref-${n}`}
              aria-label={`Reference ${n}`}
              // In a group ("1,2,4") only the outer edges reach out, so one number's area never
              // covers the next.
              className={`relative before:absolute before:-inset-y-[5px] before:content-[''] ${
                j === 0 ? 'before:-left-[9px]' : 'before:left-0'
              } ${j === nums.length - 1 ? 'before:-right-[9px]' : 'before:right-0'}`}
            >
              {n}
            </a>
          </Fragment>
        ))}
      </sup>
    );
  });
}

function References() {
  return (
    <ol
      className="grid shrink-0 grid-cols-1 gap-x-6 gap-y-1 text-[0.6875rem] leading-snug text-muted-foreground md:grid-cols-2"
      aria-label="References"
    >
      {REFERENCES.map((r) => (
        <li key={r.n} id={`ref-${r.n}`} className="flex gap-1.5">
          <span className="font-display font-bold text-primary">{r.n}</span>
          <span>
            {r.text}
            {r.href && (
              <>
                {' '}
                <a className="underline underline-offset-2" href={r.href}>
                  {r.href.replace(/^https:\/\/(www\.)?/u, '')}
                </a>
              </>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}

function Progress({ step, onPick }: { step: number; onPick: (n: number) => void }) {
  const current = STEPS[step];
  return (
    <>
      <div className="grid shrink-0 gap-1.5 border-b-2 border-foreground bg-foreground px-4 py-2 text-background md:hidden">
        <span className="font-display text-[0.8125rem] font-semibold">
          {STAGES.find((x) => x.stage === current?.stage)?.label}
        </span>
        <span className="flex gap-1" aria-hidden="true">
          {STAGES.map(({ stage }) => {
            const idx = STEPS.flatMap((s, i) => (s.stage === stage ? [i] : []));
            const firstIdx = idx[0] ?? 0;
            return (
              <i
                key={stage}
                className={`h-1.5 flex-1 ${firstIdx <= step ? 'bg-background' : 'bg-background/40'}`}
              />
            );
          })}
        </span>
      </div>
      <nav
        className="hidden shrink-0 grid-cols-7 border-b-2 border-foreground md:grid"
        aria-label="Steps"
      >
        {STAGES.map(({ stage, label }) => {
          const idx = STEPS.flatMap((s, i) => (s.stage === stage ? [i] : []));
          const firstIdx = idx[0] ?? 0;
          const lastIdx = idx[idx.length - 1] ?? 0;
          const active = idx.includes(step);
          const ground = active
            ? 'bg-foreground text-background'
            : lastIdx < step
              ? 'bg-accent'
              : 'bg-card hover:bg-muted';
          return (
            <button
              key={stage}
              type="button"
              onClick={() => onPick(firstIdx)}
              aria-current={active ? 'step' : undefined}
              className={`grid cursor-pointer gap-1.5 border-r border-border px-3 py-2 text-left last:border-r-0 focus-visible:outline-[3px] focus-visible:outline-offset-[-3px] focus-visible:outline-dashed focus-visible:outline-ring ${ground}`}
            >
              <span className="truncate font-display text-[0.8125rem] font-semibold">{label}</span>
              <span className="flex gap-1">
                {idx.map((i) => (
                  <i
                    key={i}
                    className={`h-1.5 flex-1 ${i <= step ? (active ? 'bg-background' : 'bg-foreground') : active ? 'bg-background/40' : 'bg-border'}`}
                  />
                ))}
              </span>
            </button>
          );
        })}
      </nav>
    </>
  );
}

/** Layout classes by mode; each string is literal so Tailwind sees it. */
// Footer buttons keep their label on one line; on phones they trade side padding for that room.
// Linux fonts run wider than macOS ones, so "Start again" plus "Step 18 of 18" needs this slack at 320px.
const footerButton = 'shrink-0 whitespace-nowrap max-sm:px-2.5';

const LAYOUT = {
  unmeasured: {
    outer: 'md:h-[calc(100dvh-4rem-1px)] md:overflow-hidden',
    inner:
      'max-md:p-4 md:absolute md:left-1/2 md:top-1/2 md:h-[880px] md:w-[1180px] md:[transform:translate(-50%,-50%)_scale(var(--fit))]',
    footer: 'max-md:sticky max-md:bottom-0 max-md:z-10',
    short: 'md:hidden',
    long: 'max-md:hidden',
  },
  stacked: { outer: '', inner: 'p-4', footer: 'sticky bottom-0 z-10', short: '', long: 'hidden' },
  slide: {
    outer: 'h-[calc(100dvh-4rem-1px)] overflow-hidden',
    inner:
      'absolute left-1/2 top-1/2 h-[880px] w-[1180px] [transform:translate(-50%,-50%)_scale(var(--fit))]',
    footer: '',
    short: 'hidden',
    long: '',
  },
} as const;

/** The step an address names (`#step-7` is the seventh), or null when it names none. */
function stepFromHash(hash: string): number | null {
  const match = /^#step-(\d+)$/u.exec(hash);
  const n = match ? Number(match[1]) : 0;
  return n >= 1 && n <= STEPS.length ? n - 1 : null;
}

/**
 * Keeps the open step in the address (`#step-7`), so a reload, Back from another page or a shared
 * link opens the story where the reader was (Apple HIG, "Launching"). The first step has no hash, and
 * a hash that names no step (a reference, `#ref-2`) is left alone until the step changes.
 */
function useStepInAddress(step: number, setStep: (step: number) => void) {
  useEffect(() => {
    const fromHash = () => {
      // No hash is the first step, e.g. after Back to the bare address.
      const { hash } = window.location;
      const named = hash === '' ? 0 : stepFromHash(hash);
      if (named !== null) setStep(named);
    };
    fromHash();
    window.addEventListener('hashchange', fromHash);
    return () => window.removeEventListener('hashchange', fromHash);
  }, [setStep]);
  // Starts at the step the page drew, so only a later change writes the address (and React's
  // development double run of effects sees no change).
  const written = useRef(step);
  useEffect(() => {
    if (step === written.current) return;
    written.current = step;
    if ((stepFromHash(window.location.hash) ?? 0) === step) return;
    const { pathname, search } = window.location;
    const hash = step === 0 ? '' : `#step-${step + 1}`;
    window.history.replaceState(window.history.state, '', `${pathname}${search}${hash}`);
  }, [step]);
}

export function TradeMethodExplainer() {
  const [season, setSeason] = useState(2025);
  const [step, setStep] = useState(0);
  useStepInAddress(step, setStep);
  const fit = useFitToScreen();
  const sectionRef = useRef<HTMLElement>(null);
  const layout = LAYOUT[fit.stacked === null ? 'unmeasured' : fit.stacked ? 'stacked' : 'slide'];
  // The arrow keys step through the story from anywhere on the page.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const target = e.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.closest('input, textarea, select, button, a, [role="tab"], [role="slider"]'))
      ) {
        return;
      }
      if (e.key === 'ArrowRight') setStep((n) => Math.min(STEPS.length - 1, n + 1));
      if (e.key === 'ArrowLeft') setStep((n) => Math.max(0, n - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const d = DAWSON_SEASONS.find((x) => x.season === season) ?? DAWSON_SEASONS[0];
  const s = STEPS[step];
  if (!d || !s) return null;
  const go = (n: number) => {
    setStep(Math.min(STEPS.length - 1, Math.max(0, n)));
    // Stacked, the step can be longer than the screen: start the next one at its top.
    const top = sectionRef.current?.getBoundingClientRect().top;
    if (fit.stacked && top !== undefined && top < 0) sectionRef.current?.scrollIntoView?.();
  };
  const title = typeof s.title === 'function' ? s.title(d) : s.title;
  const last = step === STEPS.length - 1;
  const next = STEPS[step + 1];

  return (
    <div
      ref={fit.ref}
      className={`ground-stone relative w-full font-sans ${layout.outer} print:h-auto print:overflow-visible`}
    >
      <div
        className={`flex flex-col gap-3 ${layout.inner} print:static print:h-auto print:w-full print:transform-none`}
        style={{ '--fit': fit.scale } as CSSProperties}
      >
        <div className="flex shrink-0 flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <h1 className="font-display text-[1.875rem] font-extrabold leading-[1.08] tracking-[-0.03em] md:text-[2.25rem]">
            How Statly values trades
          </h1>
          <div className="grid gap-2 max-sm:w-full" role="group" aria-label="Season to follow">
            <span className="font-display text-[0.75rem] font-semibold text-muted-foreground">
              Follow Jordan Dawson&apos;s season
            </span>
            {/* One row on a phone: the chips share the width instead of wrapping one season alone
                onto a second row (UI audit, 2026-12-03). */}
            <div className="grid auto-cols-fr grid-flow-col gap-2 sm:flex sm:flex-wrap">
              {DAWSON_SEASONS.map(({ season: y }) => (
                <button
                  key={y}
                  type="button"
                  aria-pressed={season === y}
                  onClick={() => setSeason(y)}
                  className={chipStyles({
                    picked: season === y,
                    className: 'max-sm:justify-center max-sm:px-0',
                  })}
                >
                  {y}
                </button>
              ))}
            </div>
          </div>
        </div>

        <section
          ref={sectionRef}
          className="ground-white flex min-h-0 flex-1 scroll-mt-28 flex-col border-2 border-foreground print:hidden"
          aria-label="How PAV is calculated, step by step"
        >
          <Progress step={step} onPick={go} />

          <div
            key={step}
            className="grid min-h-0 flex-1 animate-in content-start gap-6 overflow-y-auto p-5 fade-in slide-in-from-right-4 duration-300 motion-reduce:animate-none md:grid-cols-[4fr_6fr] md:gap-8 md:px-8 md:py-6"
          >
            <div className="grid content-start gap-3">
              <span className="font-display text-[0.75rem] font-extrabold tracking-[0.04em] text-primary">
                {s.kicker}
              </span>
              <h2 className="font-display text-[1.75rem] font-bold leading-[1.05] tracking-[-0.02em] [text-wrap:balance] md:text-[2rem]">
                {title}
              </h2>
              {(typeof s.copy === 'function' ? s.copy(d) : s.copy).map((c) => (
                <p key={c} className="max-w-[52ch] text-[0.9375rem] leading-relaxed">
                  {cite(c)}
                </p>
              ))}
            </div>
            <div className="min-w-0">
              <StepVisual step={s} season={d} />
            </div>
          </div>

          <div
            className={`flex shrink-0 items-center justify-between gap-1.5 border-t-2 border-foreground bg-card px-2 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:gap-4 sm:px-5 md:px-8 ${layout.footer}`}
          >
            <button
              type="button"
              onClick={() => go(step - 1)}
              disabled={step === 0}
              className={buttonStyles({ className: `disabled:invisible ${footerButton}` })}
            >
              ← Back
            </button>
            <span
              className="whitespace-nowrap text-[0.8125rem] text-muted-foreground sm:text-[0.875rem]"
              aria-live="polite"
            >
              Step {step + 1} of {STEPS.length}
              <span className="sr-only">: {title}</span>
            </span>
            <button
              type="button"
              onClick={() => go(last ? 0 : step + 1)}
              className={buttonStyles({ variant: 'primary', className: footerButton })}
            >
              {last || !next ? (
                'Start again'
              ) : (
                <>
                  <span className={layout.short}>Next →</span>
                  <span className={layout.long}>Next: {next.short} →</span>
                </>
              )}
            </button>
          </div>
        </section>

        <section
          aria-label="All steps for printing"
          aria-hidden="true"
          className="hidden space-y-6 print:block"
        >
          {STEPS.map((stepItem, index) => {
            const stepTitle =
              typeof stepItem.title === 'function' ? stepItem.title(d) : stepItem.title;
            const paragraphs =
              typeof stepItem.copy === 'function' ? stepItem.copy(d) : stepItem.copy;
            return (
              <article
                key={stepItem.id ?? index}
                className="break-inside-avoid border border-border bg-card p-5"
              >
                <p className="font-display text-xs font-extrabold tracking-[0.04em] text-primary">
                  {index + 1} / {STEPS.length} · {stepItem.kicker}
                </p>
                <h2 className="mt-1 font-display text-xl font-bold leading-tight">{stepTitle}</h2>
                <div className="mt-2 space-y-2">
                  {paragraphs.map((paragraph) => (
                    <p key={paragraph} className="max-w-[65ch] text-sm leading-relaxed">
                      {cite(paragraph)}
                    </p>
                  ))}
                </div>
              </article>
            );
          })}
        </section>

        <References />
      </div>
    </div>
  );
}
