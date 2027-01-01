import { cn } from '@/lib/utils';

/**
 * A chat bubble. The corner nearest its coach is square on the first of a run, so a run reads as one
 * voice. The coach's own are cobalt on the right; everyone else's are stone on the left.
 */
export function chatBubble(own: boolean, continuation: boolean, tone?: string): string {
  return cn(
    'min-w-0 rounded-2xl px-3.5 py-2',
    !continuation && (own ? 'rounded-tr-sm' : 'rounded-tl-sm'),
    tone ?? (own ? 'ground-cobalt' : 'bg-muted/70')
  );
}

/** Words in a bubble, at the size a phone sets its own messages. On cobalt, links and mentions stay white and underlined, never sun. */
export const chatText = (own: boolean): string =>
  cn(
    'text-[0.9375rem] leading-[1.35] max-md:text-[1.0625rem]',
    own &&
      '[&_[data-mention]]:text-current [&_a]:text-current [&_a]:decoration-current [&_a:hover]:text-current [&_a:active]:text-current'
  );
