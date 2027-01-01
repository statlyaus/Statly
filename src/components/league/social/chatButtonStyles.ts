import { focusOutline } from '@/components/ui/controlStyles';

/** The quiet text buttons under a member's own chat message, post or reply. */
export const quietButton = `inline-flex min-h-8 items-center max-md:min-h-11 gap-1 rounded-cut px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground active:bg-accent ${focusOutline}`;

export const destructiveQuietButton = `inline-flex min-h-8 items-center max-md:min-h-11 gap-1 rounded-cut px-2 text-xs font-medium text-destructive-text transition-colors hover:bg-destructive-soft active:bg-accent ${focusOutline}`;
