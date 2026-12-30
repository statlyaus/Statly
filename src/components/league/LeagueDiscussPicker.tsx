'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

import Modal from '@/components/ui/Modal';
import { Spinner } from '@/components/ui/Spinner';
import { buttonStyles, menuItemStyles } from '@/components/ui/controlStyles';
import { useAuth } from '@/contexts/AuthContext';
import { authenticatedFetch } from '@/lib/authenticatedFetch';

interface LeagueChoice {
  id: string;
  name: string;
}

/** Asks which league's chat a discussion belongs in, for pages outside any league. */
export function LeagueDiscussPicker({
  onChoose,
  onClose,
}: {
  onChoose: (leagueId: string) => void;
  onClose: () => void;
}): React.JSX.Element {
  const { user } = useAuth();
  const userId = user?.uid;
  const [leagues, setLeagues] = useState<LeagueChoice[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!userId) return;
    let current = true;
    setFailed(false);
    authenticatedFetch(`/api/leagues/user/${encodeURIComponent(userId)}`, undefined, userId)
      .then(async (response) => {
        if (!response.ok) throw new Error(`League list request failed with ${response.status}`);
        const { leagues: list = [] } = (await response.json()) as { leagues?: LeagueChoice[] };
        if (current) setLeagues(list.map(({ id, name }) => ({ id, name })));
      })
      .catch((error: unknown) => {
        console.error('Leagues for the discussion did not load', error);
        if (current) setFailed(true);
      });
    return () => {
      current = false;
    };
  }, [attempt, userId]);

  return (
    <Modal
      isOpen
      onClose={onClose}
      size="sm"
      title="Discuss in which league?"
      description="Your message goes to that league’s chat."
    >
      {!userId ? (
        <div className="space-y-3 text-sm text-foreground">
          <p>Sign in to discuss players with your league.</p>
          <Link href="/login" className={buttonStyles()}>
            Sign in
          </Link>
        </div>
      ) : failed ? (
        <div className="space-y-3 text-sm text-foreground" role="alert">
          <p>Your leagues did not load.</p>
          <button
            type="button"
            onClick={() => setAttempt((count) => count + 1)}
            className={buttonStyles()}
          >
            Try again
          </button>
        </div>
      ) : leagues === null ? (
        <Spinner label="Loading your leagues" />
      ) : leagues.length === 0 ? (
        <div className="space-y-3 text-sm text-foreground">
          <p>You are not in a league yet. Join or create one to discuss players.</p>
          <Link href="/leagues" className={buttonStyles()}>
            Go to leagues
          </Link>
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {leagues.map((league) => (
            <li key={league.id}>
              <button
                type="button"
                onClick={() => onChoose(league.id)}
                className={menuItemStyles()}
              >
                <span className="min-w-0 break-words">{league.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
