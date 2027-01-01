import { focusOutline } from '@/components/ui/controlStyles';

/** The quiet text buttons under a member's own chat message, post or reply. */
export const quietButton = `inline-flex min-h-8 items-center max-md:min-h-11 gap-1 rounded-cut px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground active:bg-accent ${focusOutline}`;

export const destructiveQuietButton = `inline-flex min-h-8 items-center max-md:min-h-11 gap-1 rounded-cut px-2 text-xs font-medium text-destructive-text transition-colors hover:bg-destructive-soft active:bg-accent ${focusOutline}`;

/** One action per line in a message's or a thread's menu. What destroys something comes last, in red. */
export const menuItem = `flex min-h-9 w-full items-center max-md:min-h-11 gap-3 rounded-cut px-3 text-left text-sm font-medium max-md:text-base text-foreground transition-colors hover:bg-muted active:bg-accent ${focusOutline} disabled:opacity-60`;

export const destructiveMenuItem = `flex min-h-9 w-full items-center max-md:min-h-11 gap-3 rounded-cut px-3 text-left text-sm font-medium max-md:text-base text-destructive-text transition-colors hover:bg-destructive-soft active:bg-accent ${focusOutline} disabled:opacity-60`;
