import type { SocialReportReason } from '@/types/social';

/** What a coach picks when reporting, and what a commissioner reads back. */
export const REPORT_REASON_LABELS: Record<SocialReportReason, string> = {
  harassment: 'Harassment',
  hate: 'Hateful content',
  spam: 'Spam',
  threats: 'Threats',
  'unsafe-link': 'Unsafe link',
  other: 'Other',
};
