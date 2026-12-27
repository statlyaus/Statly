import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import LegalLinks from '@/components/LegalLinks';
import { StatlyWordmark } from '@/components/brand/StatlyWordmark';
import { badgeStyles, buttonStyles, focusOutline } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { ProductHeaderBrand } from './ProductHeaderBrand';

/** The parts the Fantasy and Tipping front pages share. Each page keeps its own words and links. */

type Product = 'Fantasy' | 'Tipping';

export function ProductFrontHeader({
  product,
  homeHref,
  joinHref,
  signInHref,
}: {
  readonly product: Product;
  readonly homeHref: string;
  readonly joinHref: string;
  readonly signInHref: string;
}) {
  return (
    <header className="ground-white sticky top-0 z-40 border-b border-border">
      <nav
        aria-label="Primary"
        className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-2 sm:h-16 sm:px-6 sm:py-0 lg:px-10"
      >
        <ProductHeaderBrand href={homeHref} product={product} />

        <div className="flex items-center gap-2 sm:gap-3">
          <Link
            href={joinHref}
            className={cn(
              buttonStyles({ variant: 'ghost', size: 'sm' }),
              'hidden min-h-11 sm:inline-flex'
            )}
          >
            Join with code
          </Link>
          <Link href={signInHref} className={buttonStyles({ variant: 'outline', size: 'sm' })}>
            Sign in
          </Link>
        </div>
      </nav>
    </header>
  );
}

export function NumberedSteps({
  steps,
}: {
  readonly steps: readonly { readonly title: string; readonly body: string }[];
}) {
  return (
    <ol className="space-y-4">
      {steps.map((step, index) => (
        <li key={step.title} className="ground-white flex gap-4 border border-border bg-card p-4">
          <span className="font-display text-xl font-black leading-none text-primary tabular-nums">
            {String(index + 1).padStart(2, '0')}
          </span>
          <div>
            <h3 className="heading-card text-foreground">{step.title}</h3>
            <p className="mt-1 font-sans text-sm leading-relaxed text-muted-foreground">
              {step.body}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function FeatureBand({
  id,
  title,
  cards,
}: {
  readonly id: string;
  readonly title: string;
  readonly cards: readonly {
    readonly tag: string;
    readonly title: string;
    readonly body: string;
  }[];
}) {
  return (
    <section aria-labelledby={id} className="ground-white border-y border-border bg-background">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-10 lg:py-16">
        <div className="max-w-2xl">
          <h2 id={id} className="heading-section text-foreground">
            {title}
          </h2>
        </div>

        <div className="mt-8 grid gap-6 md:grid-cols-3">
          {cards.map((card) => (
            <article
              key={card.title}
              className="flex flex-col justify-between border border-border bg-card p-5 sm:p-6"
            >
              <div>
                <span className={badgeStyles({ tone: 'brand', size: 'sm' })}>{card.tag}</span>
                <h3 className="heading-card mt-4 text-foreground">{card.title}</h3>
                <p className="mt-2 font-sans text-sm leading-relaxed text-muted-foreground">
                  {card.body}
                </p>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

/** The closing card. Its main button is cobalt, which keeps one sun moment per screen. */
export function StartCard({
  id,
  title,
  body,
  registerHref,
  signInHref,
}: {
  readonly id: string;
  readonly title: string;
  readonly body: string;
  readonly registerHref: string;
  readonly signInHref: string;
}) {
  return (
    <section
      aria-labelledby={id}
      className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-10 lg:py-16"
    >
      <div className="ground-white border border-border bg-card p-6 sm:p-8 lg:flex lg:items-center lg:justify-between lg:gap-8">
        <div className="max-w-2xl">
          <h2 id={id} className="heading-section text-foreground">
            {title}
          </h2>
          <p className="mt-2 font-sans text-base leading-relaxed text-muted-foreground">{body}</p>
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-3 lg:mt-0 lg:shrink-0">
          <Link href={registerHref} className={buttonStyles({ variant: 'primary', size: 'lg' })}>
            Create account
            <ArrowRight className="size-5" aria-hidden="true" />
          </Link>
          <Link href={signInHref} className={buttonStyles({ variant: 'outline', size: 'lg' })}>
            Sign in
          </Link>
        </div>
      </div>
    </section>
  );
}

export function ProductFrontFooter({
  product,
  homeHref,
  tagline,
  links,
}: {
  readonly product: Product;
  readonly homeHref: string;
  readonly tagline: string;
  readonly links: readonly { readonly label: string; readonly href: string }[];
}) {
  return (
    <footer className="ground-ink pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto max-w-6xl px-4 py-10 text-sm sm:px-6 lg:px-10">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-2">
            <p className="m-0">
              <Link
                href={homeHref}
                aria-label={`Statly ${product} home`}
                className={`inline-flex min-h-11 items-center rounded-cut ${focusOutline}`}
              >
                <StatlyWordmark />
              </Link>
            </p>
            <p className="m-0 max-w-[42ch] font-sans leading-relaxed text-muted-foreground">
              {tagline}
            </p>
          </div>

          <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-6 gap-y-2">
            {links.map(({ label, href }) => (
              <Link
                key={label}
                href={href}
                className={`inline-flex min-h-11 items-center font-semibold underline-offset-4 hover:underline ${focusOutline}`}
              >
                {label}
              </Link>
            ))}
          </nav>
        </div>

        <div className="mt-8 border-t border-border pt-6">
          <LegalLinks prefix="By using Statly, you agree to our" />
        </div>
      </div>
    </footer>
  );
}
