import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type RefObject,
  type UIEvent,
} from 'react';

import type { SocialMessage } from '@/types/social';

import { isNearBottom } from './socialTimelineHelpers';
import { isUnsentId } from './useUnsentMessages';

/** How close to the oldest loaded item the reader gets before the page before it is asked for. */
const LOAD_EARLIER_PX = 400;

interface TimelineScroll {
  scrollRef: RefObject<HTMLDivElement | null>;
  onScroll: (event: UIEvent<HTMLElement>) => void;
  /** Items that arrived below while the reader was further up. */
  newCount: number;
  /** The reader is more than a screen above the end. */
  away: boolean;
  /** Call before asking for an earlier page, so the item being read stays where it is. */
  beforeLoadEarlier: () => void;
  jumpToLatest: () => void;
}

function itemsAfter(items: SocialMessage[], previous: SocialMessage): SocialMessage[] {
  const index = items.findIndex((item) => item.id === previous.id);
  // The previous last item can be gone: its coach was blocked, or a newer page replaced the list.
  return index >= 0
    ? items.slice(index + 1)
    : items.filter((item) => item.createdAt > previous.createdAt);
}

/**
 * Scrolling for an oldest-first list: it opens at the newest item, follows new ones only while the
 * reader is at the end, and otherwise counts them. An empty list starts again.
 */
export function useTimelineScroll({
  items,
  visible,
  loadingEarlier,
  followOwn = false,
  onReachStart,
  onLatestVisibleChange,
}: {
  items: SocialMessage[];
  visible: boolean;
  loadingEarlier: boolean;
  /** Also go to the end when the newest item is the viewer's own. */
  followOwn?: boolean;
  /** Loads the earlier page as the reader nears the start. Leave it out when there is none to load. */
  onReachStart?: () => void;
  onLatestVisibleChange?: (visible: boolean) => void;
}): TimelineScroll {
  const scrollRef = useRef<HTMLDivElement>(null);
  const previousLastRef = useRef<SocialMessage | null>(null);
  const previousScrollHeightRef = useRef<number | null>(null);
  const atEndRef = useRef(true);
  const [newCount, setNewCount] = useState(0);
  const [away, setAway] = useState(false);
  // Callers pass a new function on every render. As a dependency it would run the effects below, and
  // the state they set, after every render, which can loop until React gives up on the page.
  const reportLatestVisible = useEffectEvent((latestVisible: boolean) =>
    onLatestVisibleChange?.(latestVisible)
  );

  useLayoutEffect(() => {
    const element = scrollRef.current;
    reportLatestVisible(Boolean(visible && element && isNearBottom(element)));
  }, [visible]);

  // Before the effect below, which must judge "near the bottom" from the restored place.
  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element || previousScrollHeightRef.current === null) return;
    if (loadingEarlier) {
      // Something new landed below meanwhile: only the earlier page may move the reader.
      previousScrollHeightRef.current = element.scrollHeight;
      return;
    }
    element.scrollTop += element.scrollHeight - previousScrollHeightRef.current;
    element.style.overflowAnchor = '';
    previousScrollHeightRef.current = null;
  }, [items.length, loadingEarlier]);

  useEffect(() => {
    const last = items.at(-1);
    if (!last) {
      previousLastRef.current = null;
      previousScrollHeightRef.current = null;
      if (scrollRef.current) scrollRef.current.style.overflowAnchor = '';
      setNewCount(0);
      return;
    }
    const element = scrollRef.current;
    const previous = previousLastRef.current;
    if (!visible || !element || previous?.id === last.id) return;

    previousLastRef.current = last;
    const added = previous ? itemsAfter(items, previous).length : 0;
    if (previous && added === 0) return;
    // The coach's message got its answer and took its place in the list: nothing new to follow.
    const answered = Boolean(
      previous && isUnsentId(previous.id) && last.isOwn && !isUnsentId(last.id)
    );
    if (answered && !isNearBottom(element)) return;
    if (!previous || (followOwn && last.isOwn) || isNearBottom(element)) {
      element.scrollTop = element.scrollHeight;
      atEndRef.current = true;
      setNewCount(0);
      setAway(false);
      reportLatestVisible(true);
    } else {
      setNewCount((count) => count + added);
    }
  }, [followOwn, items, visible]);

  // A reader at the end stays there when the space changes: the phone keyboard opens, the message box
  // grows, or a GIF loads. None of these scrolls the list, so the newest item would slip out of view.
  // Someone using a control in the list, such as editing a message, needs that in view instead.
  const isEmpty = items.length === 0;
  useEffect(() => {
    const element = scrollRef.current;
    if (!visible || isEmpty || !element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (atEndRef.current && !element.contains(document.activeElement)) {
        element.scrollTop = element.scrollHeight;
      }
    });
    observer.observe(element);
    for (const child of element.children) observer.observe(child);
    return () => observer.disconnect();
  }, [isEmpty, visible]);

  const beforeLoadEarlier = () => {
    const element = scrollRef.current;
    if (!element) return;
    previousScrollHeightRef.current = element.scrollHeight;
    // The browser's own scroll anchoring would move a reader who has scrolled on a second time. It
    // has to be off before the page lands: by then it has already picked what to hold still.
    element.style.overflowAnchor = 'none';
  };

  return {
    scrollRef,
    newCount,
    away,
    onScroll: (event) => {
      const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
      setAway(scrollHeight - scrollTop - clientHeight > clientHeight);
      // A height still remembered means that page is already on its way.
      if (onReachStart && scrollTop < LOAD_EARLIER_PX && previousScrollHeightRef.current === null) {
        beforeLoadEarlier();
        onReachStart();
      }
      const latestIsVisible = isNearBottom(event.currentTarget);
      atEndRef.current = latestIsVisible;
      onLatestVisibleChange?.(latestIsVisible);
      if (latestIsVisible) setNewCount(0);
    },
    beforeLoadEarlier,
    jumpToLatest: () => {
      const element = scrollRef.current;
      if (element) element.scrollTop = element.scrollHeight;
      atEndRef.current = true;
      setNewCount(0);
      setAway(false);
      onLatestVisibleChange?.(true);
    },
  };
}
