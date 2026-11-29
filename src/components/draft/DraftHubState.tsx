import Image from 'next/image';
import Link from 'next/link';

import { EmptyState } from '@/components/ui/EmptyState';
import { buttonStyles } from '@/components/ui/controlStyles';
import { getTeamLogo } from '@/lib/teamLogos';

type DraftHubStateVariant = 'empty' | 'error';

type DraftHubStateProps = {
  variant: DraftHubStateVariant;
  title: string;
  description: string;
  actionHref?: string;
  actionLabel?: string;
};

type DraftTeamLogoProps = {
  team?: string | null;
  size?: number;
  decorative?: boolean;
  withCircle?: boolean;
  className?: string;
};

export function DraftTeamLogo({
  team,
  size = 20,
  decorative = true,
  withCircle = false,
  className = '',
}: DraftTeamLogoProps) {
  const safeTeam = team?.trim() ?? '';
  const src = getTeamLogo(safeTeam);
  const img = (
    <Image
      src={src}
      alt={decorative ? '' : `${safeTeam || 'Team'} logo`}
      aria-hidden={decorative ? 'true' : undefined}
      width={size}
      height={size}
      unoptimized={src.endsWith('.svg')}
      className={`shrink-0 object-contain ${className}`}
    />
  );

  if (!withCircle) return img;

  return (
    <span className="inline-flex items-center justify-center bg-muted ring-1 ring-ring">{img}</span>
  );
}

export function DraftHubState({
  variant,
  title,
  description,
  actionHref,
  actionLabel,
}: DraftHubStateProps) {
  if (variant === 'empty') {
    return (
      <EmptyState
        title={title}
        headingLevel={2}
        message={description}
        action={
          actionHref && actionLabel ? (
            <Link href={actionHref} className={buttonStyles({ variant: 'primary' })}>
              {actionLabel}
            </Link>
          ) : undefined
        }
        className="border border-border bg-card"
      />
    );
  }

  return (
    <section
      role="alert"
      className="border border-border bg-card p-8 text-card-foreground"
      aria-live="assertive"
    >
      <div className="mx-auto flex max-w-2xl flex-col items-center text-center">
        <span className="inline-flex px-3 py-1 text-xs font-semibold bg-destructive text-destructive-foreground">
          Load issue
        </span>
        <h2 className="mt-4 text-2xl font-semibold tracking-tight text-card-foreground">{title}</h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground md:text-base">{description}</p>
        {actionHref && actionLabel ? (
          <Link
            href={actionHref}
            className={buttonStyles({ variant: 'primary', className: 'mt-6' })}
          >
            {actionLabel}
          </Link>
        ) : null}
      </div>
    </section>
  );
}
