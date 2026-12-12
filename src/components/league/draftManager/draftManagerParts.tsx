import { badgeStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

/** Badge for a draft's status. */
export const getStatusBadge = (status: string) => {
  const statusColors = {
    SCHEDULED: 'bg-secondary text-secondary-foreground',
    LOBBY: '',
    COUNTDOWN: 'bg-secondary text-secondary-foreground',
    LIVE: 'bg-primary text-primary-foreground',
    PAUSED: '',
    COMPLETED: '',
  };

  return (
    <span className={cn(badgeStyles(), statusColors[status as keyof typeof statusColors])}>
      {status}
    </span>
  );
};
