import Link from 'next/link';
import { publicPageMetadata } from '@/app/siteMetadata';

import { PUBLIC_CONTACT_EMAIL } from '@/lib/publicContact';

export const metadata = {
  ...publicPageMetadata({
    title: 'Privacy policy | Statly',
    description: 'How Statly collects, uses, and protects your information.',
    path: '/privacy',
  }),
  robots: { index: true, follow: true },
};

export default function PrivacyPolicyPage() {
  return (
    <div className="max-w-3xl mx-auto px-4 py-10">
      <h1 className="heading-page mb-6">Privacy policy</h1>
      <p className="text-sm text-muted-foreground mb-8">Last updated: 26 December 2026</p>

      <section className="prose prose-neutral">
        <p>
          Statly (&quot;we&quot;, &quot;us&quot;, or &quot;our&quot;) is committed to protecting
          your privacy. This privacy policy explains how we collect, use, disclose, and safeguard
          your information when you use our website, mobile apps and services.
        </p>

        <h2>Information we collect</h2>
        <ul>
          <li>
            Account information (e.g., name, email) provided during sign up or via social login
            providers.
          </li>
          <li>
            Authentication data provided by third-party identity providers (e.g., Google, Facebook,
            Apple).
          </li>
          <li>
            What you write in leagues: messages, posts, direct messages, trade notes, and your team
            and league names.
          </li>
          <li>Reports you make, and the coaches you block.</li>
          <li>
            Technical and usage data (e.g., device, browser, pages visited) to improve our services.
          </li>
        </ul>

        <h2>How we use your information</h2>
        <ul>
          <li>To provide, operate, and maintain the Statly service.</li>
          <li>To authenticate users and secure accounts.</li>
          <li>To personalise content and improve user experience.</li>
          <li>To communicate important updates and respond to inquiries.</li>
          <li>To review reports and keep abusive users off Statly.</li>
        </ul>

        <h2>Third-party services</h2>
        <p>
          We use Firebase Authentication (Google) to manage user accounts and sign-in, and Sentry to
          report errors so we can fix them. An error report includes the page address and your
          browser and device type; it does not include your name, email address, cookies or anything
          you typed. We also record first-party page load performance metrics (Web Vitals, page path
          without query parameters, and browser type) to keep the site responsive. We do not use a
          third-party analytics or advertising service. These services process your information in
          accordance with their own privacy policies.
        </p>

        <h2>Mobile apps</h2>
        <p>
          The Statly apps for iPhone and Android use the same account and hold the same information
          as the website. They also handle the following:
        </p>
        <ul>
          <li>
            If you turn on notifications, we store a push token, which is an identifier for the app
            on your phone. We send notifications through Expo, Apple and Google. We delete the token
            when you sign out of the app or delete your account.
          </li>
          <li>
            If the app crashes, Sentry receives a crash report with the error, the app version, and
            your phone model and system version. It does not include your name, email address or
            anything you typed.
          </li>
        </ul>
        <p>
          The apps have no advertising. We do not track you across other companies&apos; apps or
          websites, and we do not sell your information.
        </p>

        <h2>Reports and blocks</h2>
        <p>
          When someone reports a message, post or coach, we keep a copy of what was reported. Your
          league&apos;s commissioners and Statly can see it, including when it came from a direct
          message. Commissioners may see who made the report. We do not tell the coach who was
          reported. When you block a coach, we store that you blocked them and do not tell them.
        </p>

        <h2>Data retention</h2>
        <p>
          We retain your information for as long as your account is active or as needed to provide
          services and comply with legal obligations.
        </p>
        <p>
          You can delete your account from your <Link href="/account">account page</Link> or in the
          app. That deletes your sign-in, name, email address, push tokens, blocks and tipping
          entries. If you have been in a league, its results, and the messages and posts you wrote
          there, stay in that league&apos;s records under the name &quot;Deleted team&quot;. Copies
          kept with a report also stay. See <Link href="/data-deletion">data deletion</Link>.
        </p>

        <h2>Your rights</h2>
        <p>
          Depending on your location, you may have rights to access, correct, or delete your
          personal data. To exercise these rights, contact us using the details below.
        </p>

        <h2>Contact</h2>
        <p>
          For questions about this policy, email{' '}
          <a href={`mailto:${PUBLIC_CONTACT_EMAIL}`}>{PUBLIC_CONTACT_EMAIL}</a>.
        </p>
      </section>
    </div>
  );
}
