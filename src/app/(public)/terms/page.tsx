import { publicPageMetadata } from '@/app/siteMetadata';

import { PUBLIC_CONTACT_EMAIL } from '@/lib/publicContact';

export const metadata = {
  ...publicPageMetadata({
    title: 'Terms of service | Statly',
    description: 'The terms and conditions for using Statly.',
    path: '/terms',
  }),
  robots: { index: true, follow: true },
};

export default function TermsPage() {
  return (
    <div className="max-w-3xl mx-auto px-4 py-10">
      <h1 className="font-display text-3xl font-bold mb-6">Terms of service</h1>
      <p className="text-sm text-muted-foreground mb-8">Last updated: 11 August 2026</p>

      <section className="prose prose-neutral">
        <p>
          These terms of service (&quot;Terms&quot;) govern your access to and use of Statly. By
          using the service, you agree to these Terms. If you do not agree, do not use Statly.
        </p>
        <h2>Use of service</h2>
        <p>
          You must use the service in compliance with applicable laws and these Terms. We may
          suspend or terminate access for violations or misuse.
        </p>
        <h2>Accounts</h2>
        <p>
          You are responsible for the security of your account and for all activities that occur
          under your account.
        </p>
        <h2>Limitation of liability</h2>
        <p>
          To the maximum extent permitted by law, Statly is not liable for any indirect, incidental,
          or consequential damages arising from your use of the service.
        </p>
        <h2>Contact</h2>
        <p>
          For questions about these Terms, email{' '}
          <a href={`mailto:${PUBLIC_CONTACT_EMAIL}`}>{PUBLIC_CONTACT_EMAIL}</a>.
        </p>
      </section>
    </div>
  );
}
