# Statly Fantasy for iOS and Android

The phone app for coaches: lineup, matchup, players, waivers, trades, drafts and chat. It is a native
Expo (React Native) app on the same API as the site, signed in with the same accounts. The server stays
the authority for every rule: the app shows what routes return and sends commands.

- `src/app`: routes only, one line each. Pages live in a folder per feature beside it.
- `src/ui`, `src/theme.ts`: shared controls and the style guide's colours.
- `src/api`: one client (bearer token, one retry with a fresh token) and the query cache.
- `~/x` is `src/x` here. `@/x` is the repository's own `src/x`: only modules with no dependencies may be
  imported, because a store build installs nothing outside this folder.

## Run it

```sh
npm ci
npm run check             # lint, types and tests
npm run ios               # needs a Mac with Xcode
npm run android           # needs the Android SDK
npm run preview           # in a browser on localhost:8099, against `npm run dev:full:local`
```

Copy `.env.example` to `.env` and fill in the public Firebase web settings for a build that reaches the
live site. With none, the sign-in page says the build is not set up.

`.github/workflows/mobile.yml` builds the release app for both systems, starts the server on made-up data
(`scripts/test-backend.sh`) and walks through the app on an Android phone, an iPhone and an iPad. Each run
keeps its screenshots as an artifact.

## Upgrades

Expo pins the version of every native package. Upgrade with `npx expo install expo@latest --fix`, then
`npx expo-doctor`. Store releases are in [the release runbook](../docs/runbooks/mobile-release.md).
