import type { MouseEvent } from 'react';

import { buttonStyles } from '@/components/ui/controlStyles';
import { useIsPhone } from '@/hooks/useIsPhone';
import { cn } from '@/lib/utils';

import type { SettingsSectionLink } from './useSettingsSection';

/** Links to each settings section: jumps down the page, or on a phone tabs that swap the section. */
export function SettingsSectionNav({
  label,
  sections,
  current,
  onSelect,
  className,
}: {
  label: string;
  sections: readonly SettingsSectionLink[];
  current: string;
  onSelect: (event: MouseEvent, id: string) => void;
  className?: string;
}): React.JSX.Element {
  const isPhone = useIsPhone();

  return (
    <nav
      aria-label={label}
      className={cn(
        'flex flex-wrap gap-2 max-md:justify-between max-md:gap-x-3 max-md:gap-y-0 max-md:border-b max-md:border-border max-[22.4rem]:justify-start max-[22.4rem]:gap-x-5',
        className
      )}
    >
      {sections.map(({ id, label: name }) => (
        <a
          key={id}
          href={`#${id}`}
          aria-current={isPhone && id === current ? 'true' : undefined}
          onClick={(event) => onSelect(event, id)}
          className={cn(
            buttonStyles({ variant: 'ghost', size: 'sm' }),
            'max-md:-mb-px max-md:rounded-none max-md:border-0 max-md:border-b-[3px] max-md:px-0.5 max-md:text-sm',
            id === current
              ? 'max-md:border-product-ring'
              : 'max-md:border-transparent max-md:font-semibold max-md:text-muted-foreground'
          )}
        >
          {name}
        </a>
      ))}
    </nav>
  );
}
