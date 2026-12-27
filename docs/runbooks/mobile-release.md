# Release the phone app

How Statly Fantasy gets into the App Store and Google Play, and the answers each console asks for. The app
is in [`mobile/`](../../mobile/README.md). Builds are made and signed by EAS (Expo's build service), so no
Mac is needed.

Only the owner can do the steps marked **Owner**: they need an account, a payment or a legal agreement.

## Before the first submission

1. **Owner:** join the Apple Developer Program (US$99 a year) and open a Google Play developer account
   (US$25 once). A personal Play account opened after 13 November 2023 must run a closed test with at
   least 12 testers for 14 days in a row before it can publish. An organisation account does not.
2. **Owner:** in the Firebase console for `statly-4cbed`, add an iOS app and an Android app, both
   `au.com.statly.fantasy`. Under Authentication, Sign-in method, Apple: add the bundle ID and make sure the
   team ID, key ID and private key are filled in. Account deletion revokes Apple's sign-in through them.
3. **Owner:** create a free Expo account and run `npx eas-cli login`, then `npx eas-cli init` in `mobile/`.
   It prints the project ID.
4. Set these for the `production` environment on EAS (`npx eas-cli env:create`). None is a secret.

   | Variable                                                                 | Value                                                                |
   | ------------------------------------------------------------------------ | -------------------------------------------------------------------- |
   | `EAS_PROJECT_ID`                                                         | From step 3. Notifications need it                                   |
   | `EXPO_PUBLIC_FIREBASE_API_KEY`, `_AUTH_DOMAIN`, `_PROJECT_ID`, `_APP_ID` | The same as the site's. The key must not be limited to web referrers |
   | `GOOGLE_SERVICES_JSON`                                                   | A file variable: Firebase's Android settings file                    |
   | `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`   | From Firebase, Google sign-in. Empty hides the button                |
   | `EXPO_PUBLIC_SENTRY_DSN`                                                 | From Sentry. Empty sends no crash reports                            |

5. Register push credentials when EAS offers: it makes the Apple push key itself. For Android, upload a
   Firebase service account key for FCM V1 in the EAS credentials page.
6. Apply the additive migration `20261226000000_social_block_push_device` to production before merging
   the server change. The release workflow refuses to deploy until it is there.
7. Optional, for invite links that open the app: add `public/.well-known/apple-app-site-association` (needs
   the Apple team ID) and `public/.well-known/assetlinks.json` (needs the SHA-256 of Google Play's signing
   certificate). Without them an invite link opens the site, which works.

## Build and submit

```sh
cd mobile
npx eas-cli build --platform all --profile production
npx eas-cli submit --platform all --profile production
```

`submit` puts the iOS build in TestFlight and the Android one in Play's internal test track as a draft.
**Owner:** check both on a phone, then press submit in each console. Raise `version` in
`mobile/app.config.ts` for each release; EAS raises the build number.

## What reviewers need working

Both stores open the app and sign in. On review days the live service must have:

- the draft worker running, and a review league with a played round, a full roster and some chat;
- a review account with a password and no two-step sign-in, kept out of real leagues. Its details go in
  App Store Connect, App Review Information, and Play Console, App access. Never commit them.

Review notes to paste:

> Statly Fantasy is a free fantasy league game for Australian football. Coaches pick real players and their
> teams compare season statistics each round. There are no purchases, entry fees, prizes, money or betting,
> and no advertising. The app is not made by or connected with the AFL.
>
> Sign in with the account supplied. It is in one league with a finished round.
>
> Member content: chat, posts and direct messages. New members accept the chat rules before posting. Open
> any message by another coach and choose More to report it or block the coach. A word filter refuses slurs.
> Reports reach us by email as well as the league commissioner, and we act within 24 hours. Contact details
> are under Account.
>
> Account deletion: Account, Delete account. It also revokes Sign in with Apple.

## Store listing

- **Name:** Statly Fantasy Footy. Never "AFL Fantasy": that is the AFL's own game, and Apple refuses names
  that use another owner's mark (guideline 5.2.1).
- **Subtitle / short description:** Category leagues with your mates
- **Category:** Sports. **Price:** free. **Countries:** Australia first.
- **Support URL:** `https://fantasy.statly.com.au/help`. **Privacy policy:** `https://statly.com.au/privacy`.
- **Keywords (Apple):** fantasy,footy,draft,league,lineup,waivers,trades,stats,category,aussie,rules
- **Copyright:** the owner's or company's name.

Description:

> Run your fantasy footy league from your phone.
>
> Statly leagues are played by category. Each round you go head to head on goals, tackles, inside 50s,
> intercepts and the other stats your league picks, and win the round one category at a time.
>
> Set your lineup before the bounce. Follow every category live. Draft with your mates against the clock.
> Claim players off waivers, offer trades and sort it out in the league chat.
>
> Free, with no ads and no betting. Statly is independent and is not connected with the AFL or its clubs.

Screenshots come from the walk-through artifacts in `mobile.yml`. Apple needs one iPhone with a Dynamic
Island and one 13-inch iPad. Play needs at least two phone screenshots, a 512px icon and a 1024 × 500
feature graphic. Show no club logos or player photos.

## Privacy answers

The same facts in both forms. The app has no advertising, no analytics and no tracking, so Apple's tracking
prompt does not apply. All data goes over HTTPS and is deleted with the account, apart from what the
privacy policy says stays in a league's records.

| Data                         | Why            | Apple label                   | Linked to the coach | Play data safety           |
| ---------------------------- | -------------- | ----------------------------- | ------------------- | -------------------------- |
| Email address, display name  | Account        | Contact Info: Email, Name     | Yes                 | Personal info: Email, Name |
| Account ID                   | Account        | Identifiers: User ID          | Yes                 | Personal info: User IDs    |
| Chat, posts, direct messages | League chat    | User Content: Messages, Other | Yes                 | Messages: Other in-app     |
| Push token                   | Notifications  | Identifiers: Device ID        | Yes                 | Device or other IDs        |
| Crash logs                   | Fixing crashes | Diagnostics: Crash Data       | No                  | App info: Crash logs       |

Answer "collected", not "shared": Google, Expo and Sentry handle it for Statly. Play's deletion question
takes `https://statly.com.au/data-deletion`.

## Age and content rating

- **Apple:** say yes to user-generated content and to messaging and chat. Say none to every content
  descriptor, to gambling, simulated gambling, contests and loot boxes. No web browsing, no advertising.
- **Play (IARC):** category "Social or communication" is wrong; choose the game or utility form that offers
  sport, then yes to users interacting and no to sharing location, purchases and gambling. Set the target
  audience to 13 and over, which keeps the app out of the Families programme.
- **Play declarations:** no ads, not a news app, no financial features, no health features, and yes to user
  accounts.

## Guideline check

| Rule                                  | Where it is met                                                               |
| ------------------------------------- | ----------------------------------------------------------------------------- |
| Apple 1.2, Play user content          | Chat rules, word filter, report, block, 24-hour review, contact details       |
| Apple 4.2 minimum functionality       | Native screens, system tabs, notifications. No web views                      |
| Apple 4.8 login services              | Sign in with Apple sits above Google on iOS                                   |
| Apple 5.1.1(v), Play account deletion | Account, Delete account, and the public deletion page                         |
| Apple 4.5.4 notifications             | Asked for in Account or after joining a league, never at launch, and optional |
| Apple 5.2.1 names and marks           | No AFL name in the title or icon, no club logos or player photos              |
| Play target API level                 | `mobile.yml` fails below API 36                                               |
| Play 16 KB pages                      | `mobile.yml` checks the alignment                                             |

The owner confirms before submitting that Statly may show the match statistics it imports (Apple 5.2.2).
