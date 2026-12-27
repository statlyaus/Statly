import { DraftTeamLogo } from '@/components/draft/DraftHubState';
import { fieldStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

// A label rather than `aria-labelledby`, which the menu's button drops.
export function clubFilterButtonProps(selectedLabel: string) {
  return {
    'aria-label': `Club: ${selectedLabel || 'All clubs'}`,
    className: cn(fieldStyles(), 'flex items-center justify-between gap-2 text-left'),
  };
}

/** What the closed club filter shows, before and after its menu has loaded. */
export function ClubFilterFace({ selectedClub, label }: { selectedClub: string; label: string }) {
  return (
    <>
      <span className="flex min-w-0 flex-1 items-center gap-2">
        {selectedClub ? (
          <>
            <DraftTeamLogo
              team={label}
              size={20}
              withCircle
              decorative
              className="shrink-0 bg-background"
            />
            <span className="truncate">{label}</span>
          </>
        ) : (
          <span className="truncate text-field-foreground/80">All clubs</span>
        )}
      </span>
      <span className="shrink-0 text-xs text-muted-foreground" aria-hidden>
        ▾
      </span>
    </>
  );
}
