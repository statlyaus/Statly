import Link from 'next/link';
import { publicPageMetadata } from '@/app/siteMetadata';

import { PUBLIC_CONTACT_EMAIL } from '@/lib/publicContact';

export const metadata = {
  ...publicPageMetadata({
    title: 'Data deletion | Statly',
    description: 'How to delete your Statly account and personal data.',
    path: '/data-deletion',
  }),
  robots: { index: true, follow: true },
};

export default function DataDeletionPage() {
  return (
    <div className="max-w-3xl mx-auto px-4 py-10">
      <h1 className="heading-page mb-6">Data deletion</h1>
      <p className="text-sm text-muted-foreground mb-8">Last updated: 26 December 2026</p>

      <section className="prose prose-neutral">
        <p>
          You can request deletion of your account and associated personal data at any time. Once
          your request is processed, your account will be permanently removed and cannot be
          restored.
        </p>

        <h2>How to delete your account</h2>
        <p>
          Signed-in members can delete their account directly from{' '}
          <Link href="/account">Account settings</Link>, or from Account in the mobile app, without
          sending an email.
        </p>
        <p>If you cannot sign in, you can request deletion by email:</p>
        <ol>
          <li>
            Send an email to <a href={`mailto:${PUBLIC_CONTACT_EMAIL}`}>{PUBLIC_CONTACT_EMAIL}</a>{' '}
            from the email address associated with your Statly account, with the subject:{' '}
            <em>Account Deletion Request</em>.
          </li>
          <li>
            We will verify your request and finish deleting your account within 30 days. You will
            receive a confirmation email once deletion is complete.
          </li>
        </ol>

        <h2>What will be deleted</h2>
        <ul>
          <li>Account profile and authentication data.</li>
          <li>Personal information stored in our systems that is associated with your account.</li>
          <li>
            Your push tokens, the coaches you blocked, and any block another coach placed on you.
          </li>
          <li>Your tipping entries.</li>
        </ul>

        <h2>What stays</h2>
        <p>
          If you have been in a league, its results, and the messages and posts you wrote there,
          stay in that league&apos;s records under the name &quot;Deleted team&quot;. Copies kept
          with a report, and anything we must keep by law, also stay. To have something you wrote
          removed, delete it before you delete your account, or email us.
        </p>

        <h2>Questions</h2>
        <p>
          If you have questions about data deletion or privacy, contact us at
          <a className="ml-1" href={`mailto:${PUBLIC_CONTACT_EMAIL}`}>
            {PUBLIC_CONTACT_EMAIL}
          </a>
          .
        </p>
      </section>
    </div>
  );
}
