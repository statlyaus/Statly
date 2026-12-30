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
      <p className="text-sm text-muted-foreground mb-8">Last updated: 30 December 2026</p>

      <section className="prose prose-neutral">
        <p>
          Statly (&quot;we&quot;, &quot;us&quot;, or &quot;our&quot;) is committed to protecting
          your privacy. This privacy policy explains how we collect, use, disclose, and safeguard
          your information when you use our website, mobile apps, browser extension and services.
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
        <p>These companies handle some of your information so Statly can work:</p>
        <ul>
          <li>
            Google runs our account sign-in through Firebase Authentication, and hosts the website
            and its database on Google Cloud. If you import a league from a screenshot, we send the
            image to Google&apos;s Gemini service to read the league, team and coach names and the
            ladder positions. We do not keep the image.
          </li>
          <li>Redis Cloud passes live draft and chat updates between our servers.</li>
          <li>
            Sentry receives a report when something breaks, and timings for a sample of page
            requests. A report includes the page address and technical details of the fault. We
            leave out your name, email address, cookies and searches, but a page address can include
            your account ID, and an error message can quote text you entered.
          </li>
          <li>
            Resend delivers our league emails, and tip reminders if you turn them on. It receives
            your email address and the text of the email.
          </li>
          <li>
            GIPHY supplies the GIFs in league chat and direct messages. When you open the GIF picker
            or see a GIF, your browser contacts GIPHY. It receives your IP address, your browser
            type, a random ID for that visit, what you searched for, and which GIFs you saw and
            sent.
          </li>
        </ul>
        <p>Each company handles that information under its own privacy policy.</p>
        <p>
          A coach can use an image from another website as their team symbol. When you see it, your
          browser contacts that website, which receives your IP address and browser type.
        </p>
        <p>We do not use a third-party analytics or advertising service.</p>
        <p>
          We measure how quickly pages load ourselves. Each measurement records the page address
          without your searches, the load times, the time, your browser type and a random ID for
          that visit.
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

        <h2>Browser extension</h2>
        <p>
          Statly Companion adds Statly ranks to player names on the footy sites it lists. It looks
          for the names inside your browser. When you open one of those sites, the extension may ask
          us for the latest ranks, but it does not tell us which site or page you are on.
        </p>
        <ul>
          <li>
            When you connect your account, the extension holds a sign-in token that lasts about an
            hour. It sends us the token and your chosen league to load your league&apos;s ranks and
            matchup, and keeps a copy of them. Your browser forgets the token and the copy when you
            disconnect or close the browser.
          </li>
          <li>
            Your browser remembers your chosen league until you disconnect, and whether ranks are on
            until you remove the extension.
          </li>
          <li>
            Ranks are added to the page you are reading, with who has the player in your league. The
            site you are on could read them.
          </li>
          <li>
            When you import a league from its ladder, the extension reads the page in front of you
            for the league, team and coach names and the ladder positions. They stay in your browser
            until you create the league on Statly.
          </li>
          <li>
            If you choose to import from a screenshot instead, the extension sends us a picture of
            the part of the page you can see. Google&apos;s Gemini service reads it, as described
            above.
          </li>
        </ul>
        <p>
          We use what the extension handles only for these features. We do not sell it or use it for
          advertising. Our use of it follows the Chrome Web Store User Data Policy, including the
          Limited Use requirements.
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
