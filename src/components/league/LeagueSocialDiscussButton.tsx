'use client';

import { useState } from 'react';
import { MessageCircle } from 'lucide-react';

import { useLeagueSocialWidget } from '@/components/league/social/LeagueSocialWidgetProvider';
import type { SocialDiscussionContext } from '@/types/social';
import { buttonStyles } from '@/components/ui/controlStyles';

import { LeagueDiscussPicker } from './LeagueDiscussPicker';

interface LeagueSocialDiscussButtonProps {
  context: SocialDiscussionContext;
  leagueId?: string;
  className?: string;
  label?: string;
}

export function LeagueSocialDiscussButton({
  context,
  leagueId,
  className = '',
  label = 'Discuss',
}: LeagueSocialDiscussButtonProps): React.JSX.Element {
  const social = useLeagueSocialWidget();
  const targetLeagueId = leagueId ?? social.leagueId;
  const [choosingLeague, setChoosingLeague] = useState(false);

  const discussIn = (chosenLeagueId: string) =>
    social.open({ leagueId: chosenLeagueId, view: 'chat', context });

  return (
    <>
      <button
        type="button"
        onClick={() => (targetLeagueId ? discussIn(targetLeagueId) : setChoosingLeague(true))}
        aria-label={`${label}: ${context.title}`}
        className={`${buttonStyles({ variant: 'outline', size: 'xs' })} ${className}`}
      >
        <MessageCircle className="size-4" aria-hidden="true" />
        {label}
      </button>
      {choosingLeague ? (
        <LeagueDiscussPicker
          onChoose={(chosenLeagueId) => {
            setChoosingLeague(false);
            discussIn(chosenLeagueId);
          }}
          onClose={() => setChoosingLeague(false)}
        />
      ) : null}
    </>
  );
}
