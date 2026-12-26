import type { ReactElement } from 'react';
import { CalendarPlus } from 'lucide-react';

import { buttonStyles } from '@/components/ui/controlStyles';
import { STATLY_PUBLIC_ORIGIN } from '@/lib/statlyOrigins';

/**
 * A club's season in the visitor's calendar. A `webcal:` address makes Apple Calendar and Outlook
 * subscribe, so a moved match moves there too. Google Calendar takes the same address in its own link.
 */
export function CalendarLinks({ path }: { readonly path: string }): ReactElement {
  const feed = `${STATLY_PUBLIC_ORIGIN}${path}`.replace(/^https?:/, 'webcal:');
  return (
    <div className="flex flex-wrap gap-3">
      <a href={feed} className={buttonStyles({ variant: 'primary' })}>
        <CalendarPlus aria-hidden="true" className="size-4" />
        Add to Apple or Outlook
      </a>
      <a
        href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(feed)}`}
        target="_blank"
        rel="noreferrer"
        className={buttonStyles({ variant: 'outline' })}
      >
        Add to Google Calendar
      </a>
    </div>
  );
}
