<!-- cspell:words Wheelo -->

# Release the browser extension

How Statly Companion gets into the Chrome Web Store, and the answers its dashboard asks for. The extension
is in [`extension/`](../../extension/README.md).

Only the owner can do the steps marked **Owner**: they need an account, a payment or an agreement.

## Before the first upload

1. **Owner:** open a [Chrome Web Store developer account](https://chrome.google.com/webstore/devconsole) and
   pay its one-time fee. The account's email address cannot be changed later.
2. **Owner:** verify the contact email and turn on 2-Step Verification. The store publishes nothing without
   both.
3. Check that the [privacy policy](https://statly.com.au/privacy) on the live site has its "Browser
   extension" section. A reviewer opens it.

## Build and upload

1. Raise `version` in `extension/manifest.json`. The store refuses a number that is not higher than the last.
2. Run `npm run extension:package`. It writes `dist/statly-companion-<version>.zip`, without the access to
   localhost that local development uses.
3. Unzip it into a new folder, choose **Load unpacked** in `chrome://extensions`, and check on real sites:
   ranks on a FootyWire player list, Connect, the matchup, and an import from a ladder.
4. **Owner:** in the dashboard choose **Add new item** the first time and **Upload new package** after that,
   then submit for review. "Unlisted" gives a link to share before it appears in search.

Chrome updates everyone who has it installed once the new version is published.

## Store listing

- **Name:** Statly Companion: Fantasy Footy. Leave "AFL Fantasy" out: that is the AFL's own game.
- **Language:** English (Australia). **Category:** the closest to sport that the dashboard offers.
- **Support:** `https://fantasy.statly.com.au/help`. **Website:** `https://fantasy.statly.com.au`.
- **Screenshots:** 1280 × 800, at least one. Use a plain page and a made-up league. Show no club logos,
  player photos or another site's design.

Description:

> See how players rate in a Statly category league while you read about them.
>
> Statly Companion puts a player's Statly rank and best categories next to their name on FootyWire,
> AFL.com.au, DFS Australia, FanFooty, Wheelo Ratings, Zero Hanger and Keeper Fantasy. Hover over a rank to
> see the numbers behind it.
>
> Connect your Statly account and the ranks use your league's categories. They also show whether a player is
> on your team, on another team, on waivers or a free agent. Open the extension to see your matchup this
> round and the closest categories.
>
> Moving a league to Statly? Open its ladder, then choose "Import this page's league". The team and coach
> names are filled in for you.
>
> You do not need an account to see ranks. The extension is free and has no ads. Statly is independent and is
> not connected with the AFL, its clubs or the sites listed here.

Do not advertise import from a screenshot until it has been checked on the live site. It needs
`GEMINI_API_KEY` on the server, and the key must belong to a Google Cloud project with billing on. Google
may use images sent with an unpaid key to improve its own products, which would break the Limited Use
promise in the privacy policy.

## Privacy answers

**Single purpose:** Show an AFL fantasy coach their Statly league and its player ranks while they use other
footy sites, and bring a league from one of those sites into Statly.

| Permission                                 | Why                                                                                                                                                                          |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `storage`                                  | Remembers the chosen league and whether ranks are on. Holds the sign-in token and a copy of the leagues, matchup and ranks until the coach disconnects or closes the browser |
| `activeTab`                                | Reads the ladder on the current tab, or takes a picture of it, only after the coach opens the extension and chooses that import                                              |
| `scripting`                                | Runs that one read of the ladder                                                                                                                                             |
| `https://fantasy.statly.com.au/*`          | Loads the coach's league and player ranks, connects the extension when they press Connect on Statly, and receives the picture for a screenshot import                        |
| The seven footy sites in `content_scripts` | Finds player names on the page and puts a rank beside each. Names are matched in the browser, and Statly is not told the page                                                |

**Remote code:** no. Every script is in the package.

Data collected, all of it only for the features above:

| Dashboard data type                 | Answer | What it is                                                                                                  |
| ----------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------- |
| Personally identifiable information | Yes    | Coach names on a ladder the coach imports                                                                   |
| Authentication information          | Yes    | A Statly sign-in token that lasts about an hour                                                             |
| Website content                     | Yes    | League, team and coach names and ladder positions from an imported ladder, or a picture of it when they ask |
| Everything else                     | No     | No browsing history, activity, location, messages, health or payment details                                |

Tick all three statements: data is not sold, not used for anything unrelated, and not used for credit
decisions. Privacy policy: `https://statly.com.au/privacy`, which also carries the Limited Use statement.

**Test instructions:** give the reviewer the review account from the
[phone app release](mobile-release.md). Ask them to sign in at `https://fantasy.statly.com.au`, press Connect
in the extension and "Connect extension" on the page it opens, then open a FootyWire player page. Never commit the account's details.
