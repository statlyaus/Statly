'use client';

import { useState, useMemo } from 'react';
import { useLivePlayerStats, useTimeSinceUpdate } from '@/hooks/useLivePlayerStats';
import { formatInTimezone, getBrowserTimeZone } from '@/lib/timezone';
import { buttonStyles } from '@/components/ui/controlStyles';

export default function LiveStatsDemo() {
  // Input vs committed UID to prevent request storms while typing. Nothing loads until a manager
  // enters a match, so the page never shows a hardcoded match as if it were current.
  const [inputUid, setInputUid] = useState('');
  const [matchUid, setMatchUid] = useState<string | null>(null);
  const [pollInterval, setPollInterval] = useState(30000);

  const {
    data,
    players,
    isLoading,
    error,
    timeSinceUpdate,
    refresh,
    hasData,
    isEmpty,
    playerCount,
  } = useLivePlayerStats(matchUid, { pollInterval });

  const timeSinceText = useTimeSinceUpdate(timeSinceUpdate);
  const timeZone = useMemo(() => getBrowserTimeZone(), []);

  const commitUid = () => {
    const trimmed = inputUid.trim();
    setMatchUid(trimmed === '' ? null : trimmed);
  };

  // Commit UID on Enter key
  const onUidKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitUid();
    }
  };

  // Refresh: commit if UID changed, else trigger refresh
  const onRefreshClick = () => {
    if (inputUid.trim() !== (matchUid ?? '')) {
      commitUid();
    } else {
      refresh();
    }
  };

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="mb-8">
        <h1 className="text-3xl font-bold mb-4">Live AFL Player Statistics</h1>

        {/* Controls */}
        <div className="bg-muted p-4 mb-6 space-y-4">
          <div className="flex gap-4 items-center">
            <label htmlFor="match-uid" className="font-medium">
              Match UID:
            </label>
            <input
              id="match-uid"
              type="text"
              value={inputUid}
              onChange={(e) => setInputUid(e.target.value)}
              onKeyDown={onUidKeyDown}
              className="px-3 py-2 border rounded-md flex-1"
              placeholder="e.g., 2025-R18-ADE-COL"
              aria-label="Match UID"
            />
            <button
              type="button"
              onClick={onRefreshClick}
              disabled={isLoading || inputUid.trim() === ''}
              className={buttonStyles({ variant: 'primary' })}
              aria-busy={isLoading}
            >
              {isLoading ? 'Loading...' : inputUid.trim() !== matchUid ? 'Load' : 'Refresh'}
            </button>
          </div>

          <div className="flex gap-4 items-center">
            <label htmlFor="poll-interval" className="font-medium">
              Poll Interval:
            </label>
            <select
              id="poll-interval"
              value={pollInterval}
              onChange={(e) => setPollInterval(Number(e.target.value))}
              className="px-3 py-2 border rounded-md"
            >
              <option value={10000}>10 seconds</option>
              <option value={30000}>30 seconds</option>
              <option value={60000}>1 minute</option>
              <option value={120000}>2 minutes</option>
            </select>
          </div>
        </div>

        {/* Status */}
        <div className="bg-card border p-4 mb-6" aria-live="polite" aria-busy={isLoading}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div
                className={`w-3 h-3 rounded-full ${isLoading ? 'bg-warning' : hasData ? 'bg-success' : 'bg-muted-foreground'}`}
              />
              <span className="font-medium">
                {isLoading ? 'Loading...' : hasData ? 'Live Data Connected' : 'No Data'}
              </span>
            </div>

            {timeSinceText && (
              <div className="text-sm text-muted-foreground">
                Last updated {timeSinceText} • Source: Footywire via fitzRoy
              </div>
            )}
          </div>

          {hasData && (
            <div className="text-sm text-muted-foreground mt-2">
              {playerCount} players • Match: {data?.matchUid}
            </div>
          )}
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="bg-destructive-soft border border-destructive-text/30 p-4 mb-6">
          <h3 className="font-medium text-destructive-text mb-2">Error</h3>
          <p className="text-destructive-text">{error}</p>
        </div>
      )}

      {/* No match chosen yet */}
      {matchUid === null && (
        <div className="mb-6 border border-border bg-card p-4 text-card-foreground">
          <h2 className="mb-2 font-medium">No match selected</h2>
          <p className="text-muted-foreground">
            Enter a match UID above and press Load to see its live player statistics.
          </p>
        </div>
      )}

      {/* Empty State */}
      {isEmpty && !isLoading && (
        <div className="bg-warning-soft border border-warning p-4 mb-6">
          <h3 className="font-medium text-warning-text mb-2">No Data Available</h3>
          <p className="text-warning-text">
            No player statistics found for match &quot;{matchUid}&quot;. This could mean:
          </p>
          <ul className="list-disc list-inside text-warning-text mt-2 space-y-1">
            <li>The match hasn&apos;t started yet</li>
            <li>The match UID is incorrect</li>
            <li>The ETL pipeline hasn&apos;t collected data for this match</li>
          </ul>
        </div>
      )}

      {/* Players Grid */}
      {hasData && (
        <div className="space-y-6">
          <h2 className="text-2xl font-bold">Player Statistics</h2>

          <div className="grid gap-4">
            {players.map((player) => (
              <div key={player.player_uid} className="bg-card border p-4">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-semibold text-lg">
                    {player.player_uid.replace('ply_', '').replace(/_/g, ' ')}
                  </h3>
                  <span className="text-sm text-muted-foreground">
                    {formatInTimezone(new Date(player.last_seen_at), timeZone, 'p')}
                  </span>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
                  {Object.entries(player.stats).map(([stat, value]) => (
                    <div key={stat} className="text-center">
                      <div className="text-xs text-muted-foreground uppercase tracking-wider">
                        {stat.replace(/_/g, ' ')}
                      </div>
                      <div className="text-lg font-semibold">{value ?? '-'}</div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
