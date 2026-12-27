'use client';

import {
  AlertTriangle,
  CircleMinus,
  CirclePlus,
  Clock3,
  ListChecks,
  MessageCircle,
  RefreshCw,
  Repeat2,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { EmptyState } from '@/components/ui/EmptyState';
import { alertStyles, buttonStyles } from '@/components/ui/controlStyles';
import { formatLeagueTime } from '@/lib/leagueTime';
import type { SocialMessage } from '@/types/social';

import SafeSocialText from './SafeSocialText';
import { isNearBottom } from './socialTimelineHelpers';

interface ActivityPanelProps {
  activity: SocialMessage[];
  hasEarlierActivity: boolean;
  loading: boolean;
  loadingEarlier: boolean;
  error?: string | null;
  visible?: boolean;
  compact?: boolean;
  onRetry: () => Promise<void> | void;
  onLoadEarlier: () => Promise<void> | void;
  onLatestVisibleChange?: (visible: boolean) => void;
  onDiscuss?: (activity: SocialMessage) => void;
}

type ActivityKind =
  'draft' | 'addition' | 'removal' | 'trade' | 'waiver' | 'error' | 'commissioner' | 'general';

interface ActivityPresentation {
  kind: ActivityKind;
  label: string;
  icon: LucideIcon;
  accentClass: string;
  labelClass: string;
}

const COMMISSIONER_CHANGE: ActivityPresentation = {
  kind: 'commissioner',
  label: 'Commissioner change',
  icon: ShieldCheck,
  accentClass: 'border-l-brand-bar',
  labelClass: 'text-secondary-foreground',
};

export function getActivityPresentation(content: string): ActivityPresentation {
  const normalized = content.toLocaleLowerCase();

  // First, because the rest of the post, the reason included, can use any of the words below.
  if (/^commissioner /.test(normalized)) return COMMISSIONER_CHANGE;
  if (/\b(failed|reversed|voided|cancelled|canceled|rejected)\b/.test(normalized)) {
    return {
      kind: 'error',
      label: 'Transaction issue',
      icon: AlertTriangle,
      accentClass: 'border-l-destructive-text',
      labelClass: 'text-destructive-text',
    };
  }
  if (
    /\bwaiver(s)?\b.*\b(pending|submitted|processing)\b/.test(normalized) ||
    /\b(pending|submitted|processing)\b.*\bwaiver(s)?\b/.test(normalized)
  ) {
    return {
      kind: 'waiver',
      label: 'Waiver pending',
      icon: Clock3,
      accentClass: 'border-l-warning-text',
      labelClass: 'text-warning-text',
    };
  }
  if (/\btrade(d|s)?\b/.test(normalized)) {
    return {
      kind: 'trade',
      label: 'Trade completed',
      icon: Repeat2,
      accentClass: 'border-l-primary',
      labelClass: 'text-primary',
    };
  }
  if (/\bcommissioner\b/.test(normalized)) return COMMISSIONER_CHANGE;
  if (/\b(added|signed|claimed|acquired)\b/.test(normalized)) {
    return {
      kind: 'addition',
      label: 'Player added',
      icon: CirclePlus,
      accentClass: 'border-l-success',
      labelClass: 'text-success',
    };
  }
  if (/\b(removed|dropped|delisted|waived)\b/.test(normalized)) {
    return {
      kind: 'removal',
      label: 'Player removed',
      icon: CircleMinus,
      accentClass: 'border-l-muted-foreground',
      labelClass: 'text-muted-foreground',
    };
  }
  if (/\b(draft(ed)?|selection|selected|pick(ed)?)\b/.test(normalized)) {
    return {
      kind: 'draft',
      label: 'Draft selection',
      icon: ListChecks,
      accentClass: 'border-l-brand-bar',
      labelClass: 'text-secondary-foreground',
    };
  }

  return {
    kind: 'general',
    label: 'League update',
    icon: RefreshCw,
    accentClass: 'border-l-muted-foreground',
    labelClass: 'text-muted-foreground',
  };
}

export default function ActivityPanel({
  activity,
  hasEarlierActivity,
  loading,
  loadingEarlier,
  error,
  visible = true,
  compact = false,
  onRetry,
  onLoadEarlier,
  onLatestVisibleChange,
  onDiscuss,
}: ActivityPanelProps): React.JSX.Element {
  const scrollRef = useRef<HTMLDivElement>(null);
  const previousLastIdRef = useRef<string | null>(null);
  const previousScrollHeightRef = useRef<number | null>(null);
  const hasInitializedRef = useRef(false);
  const [newActivityCount, setNewActivityCount] = useState(0);
  const latestActivity = activity.at(-1);

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!visible || !element) {
      onLatestVisibleChange?.(false);
      return;
    }
    onLatestVisibleChange?.(isNearBottom(element));
  }, [onLatestVisibleChange, visible]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!visible || !element || !latestActivity) return;

    if (!hasInitializedRef.current) {
      element.scrollTop = element.scrollHeight;
      hasInitializedRef.current = true;
      previousLastIdRef.current = latestActivity.id;
      onLatestVisibleChange?.(true);
      return;
    }

    if (previousLastIdRef.current === latestActivity.id) return;
    const shouldFollow = isNearBottom(element);
    previousLastIdRef.current = latestActivity.id;
    if (shouldFollow) {
      element.scrollTop = element.scrollHeight;
      setNewActivityCount(0);
      onLatestVisibleChange?.(true);
    } else {
      setNewActivityCount((count) => count + 1);
    }
  }, [latestActivity, onLatestVisibleChange, visible]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element || previousScrollHeightRef.current === null || loadingEarlier) return;
    element.scrollTop += element.scrollHeight - previousScrollHeightRef.current;
    previousScrollHeightRef.current = null;
  }, [activity.length, loadingEarlier]);

  function handleLoadEarlier(): void {
    if (scrollRef.current) {
      previousScrollHeightRef.current = scrollRef.current.scrollHeight;
    }
    void onLoadEarlier();
  }

  function jumpToLatest(): void {
    const element = scrollRef.current;
    if (element) element.scrollTop = element.scrollHeight;
    setNewActivityCount(0);
    onLatestVisibleChange?.(true);
  }

  return (
    <section
      aria-labelledby="league-activity-heading"
      className={`flex min-h-0 flex-1 flex-col overflow-hidden ${
        compact ? 'bg-muted text-foreground' : ' border border-border bg-muted text-foreground'
      }`}
    >
      <header className={compact ? 'sr-only' : 'border-b border-border bg-card px-4 py-3'}>
        <h2 id="league-activity-heading" className="heading-card text-foreground">
          League activity
        </h2>
        <p className="text-xs text-muted-foreground">
          Draft picks, transactions, results, and commissioner actions
        </p>
      </header>

      <div className="relative min-h-0 flex-1">
        <div
          ref={scrollRef}
          className={`h-full overflow-y-auto ${compact ? 'min-h-0 px-3 py-2' : 'min-h-64 px-4 py-3'}`}
          aria-busy={loading || loadingEarlier}
          onScroll={(event) => {
            const latestIsVisible = isNearBottom(event.currentTarget);
            onLatestVisibleChange?.(latestIsVisible);
            if (latestIsVisible) {
              setNewActivityCount(0);
            }
          }}
        >
          {hasEarlierActivity ? (
            <div className="mb-4 flex justify-center">
              <button
                type="button"
                onClick={handleLoadEarlier}
                disabled={loadingEarlier}
                className={buttonStyles({ size: 'sm' })}
              >
                {loadingEarlier ? 'Loading…' : 'Load earlier activity'}
              </button>
            </div>
          ) : null}

          {loading && activity.length === 0 ? (
            <p role="status" className="py-10 text-center text-sm text-muted-foreground">
              Loading league activity…
            </p>
          ) : error && activity.length === 0 ? (
            <div
              className={alertStyles({
                tone: 'error',
                className: 'mx-auto max-w-sm p-4 text-center',
              })}
            >
              <p role="alert" className="text-sm font-medium text-destructive-text">
                {error}
              </p>
              <button
                type="button"
                onClick={() => void onRetry()}
                className={buttonStyles({ size: 'sm', className: 'mt-3' })}
              >
                Retry
              </button>
            </div>
          ) : activity.length === 0 ? (
            compact ? (
              <div className="py-10 text-center">
                <p className="text-sm font-semibold text-foreground">No league activity yet</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  League events will appear here as the season progresses.
                </p>
              </div>
            ) : (
              <EmptyState message="No league activity yet. League events will appear here as the season progresses." />
            )
          ) : (
            <ol className={compact ? 'space-y-2' : 'space-y-3'} aria-label="League activity">
              {activity.map((item) => {
                const presentation = getActivityPresentation(item.content);
                const ActivityIcon = presentation.icon;

                return (
                  <li key={item.id}>
                    <article
                      data-activity-kind={presentation.kind}
                      className={`border-l-4 border-border bg-card ${presentation.accentClass} ${
                        compact ? 'px-3 py-3' : 'border px-3 py-3'
                      }`}
                    >
                      <div
                        className={`mb-2 inline-flex items-center gap-1.5 text-xs font-semibold ${presentation.labelClass}`}
                      >
                        <ActivityIcon className="size-3.5" aria-hidden="true" />
                        <span>{presentation.label}</span>
                      </div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <SafeSocialText value={item.content} />
                          <time
                            dateTime={item.createdAt}
                            className="mt-1 block text-xs text-muted-foreground"
                          >
                            {formatLeagueTime(item.createdAt, undefined)}
                          </time>
                        </div>
                        {onDiscuss ? (
                          <button
                            type="button"
                            onClick={() => onDiscuss(item)}
                            className={buttonStyles({ size: 'sm', className: 'shrink-0' })}
                          >
                            <MessageCircle className="size-4" aria-hidden="true" />
                            Discuss
                          </button>
                        ) : null}
                      </div>
                    </article>
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        {newActivityCount > 0 ? (
          <button
            type="button"
            onClick={jumpToLatest}
            className={buttonStyles({
              variant: 'primary',
              size: 'sm',
              className: 'absolute bottom-3 left-1/2 z-10 -translate-x-1/2 shadow-hard',
            })}
          >
            {newActivityCount === 1
              ? 'Show 1 new activity item'
              : `Show ${newActivityCount} new activity items`}
          </button>
        ) : null}
      </div>
    </section>
  );
}
