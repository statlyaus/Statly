import Link from 'next/link';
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
      <h1 className="heading-page mb-6">Terms of service</h1>
      <p className="text-sm text-muted-foreground mb-8">Last updated: 26 December 2026</p>

      <section className="prose prose-neutral">
        <p>
          These terms of service (&quot;Terms&quot;) govern your access to and use of Statly, on the
          web and in our mobile apps. By using the service, you agree to these Terms. If you do not
          agree, do not use Statly.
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
        <h2>What you post</h2>
        <p>
          Statly has league chat, message boards and direct messages. You are responsible for what
          you write there, and for your team and league names. We do not tolerate objectionable
          content or abusive users. You must not post:
        </p>
        <ul>
          <li>hate speech, slurs, or attacks on someone because of who they are;</li>
          <li>harassment, bullying, threats, or encouragement of violence or self-harm;</li>
          <li>sexual content, or any content that sexualises or exploits children;</li>
          <li>someone else&apos;s private information;</li>
          <li>spam, scams, or anything unlawful.</li>
        </ul>
        <p>
          Statly refuses messages, posts and names that contain certain slurs. That check does not
          catch everything, so you can also act yourself:
        </p>
        <ul>
          <li>
            Report a message, post, reply or coach by choosing Report beside it. The report goes to
            Statly and to your league&apos;s commissioners.
          </li>
          <li>
            Block a coach by choosing Block beside something they wrote. You will no longer see what
            they write in any league, and neither of you can send the other a direct message. You
            can unblock them on your <Link href="/account">account page</Link>.
          </li>
          <li>
            If you cannot use those options, email{' '}
            <a href={`mailto:${PUBLIC_CONTACT_EMAIL}`}>{PUBLIC_CONTACT_EMAIL}</a>.
          </li>
        </ul>
        <p>
          We review reports within 24 hours. When content breaks these rules we remove it, and we
          eject the user who posted it from Statly.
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
