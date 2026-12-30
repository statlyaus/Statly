# Authorization model

- Status: documented current behaviour; describes what is enforced today, not a proposed redesign
- Last verified against source: 2026-10-04

Statly keeps three questions separate: who is calling, which league context they are acting in, and
whether the action is operational rather than competition state.

## Access tiers

| Tier                     | Requirement                                                                                                        | Resolved by                                                                                | Examples                                                                       |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------ |
| Public                   | none                                                                                                               | route code                                                                                 | player and match reads, public draft and trade research, `/api/ping`           |
| User                     | verified Firebase identity                                                                                         | `getAuthenticatedUserId` (`src/lib/serverAuth.ts`)                                         | `/api/leagues`, `/api/dashboard/home`, team actions                            |
| League participant       | active `LeagueMember`                                                                                              | `getLeagueMembershipAccess` (`src/server/leagues/membership.ts`)                           | own roster and lineup writes, social posting, own draft queue and watchlist    |
| League manager           | league owner or co-commissioner                                                                                    | `canManageLeague` / `LeagueMembershipAccess.canManage`                                     | waiver processing, league settings, social moderation, draft lifecycle actions |
| Basketball section       | listed in `BASKETBALL_ALLOWED_USER_IDS` (unset: any user outside production, nobody in production); others get 404 | `canUseBasketball` (`src/server/basketball/basketballAccess.ts`)                           | every `/basketball` page and `/api/basketball/*` route, before the owner check |
| Basketball profile owner | `BasketballLeague.ownerId === userId`; non-owners get 404                                                          | `requireBasketballLeagueOwner` (`src/server/basketball/leagues/basketballLeagueAccess.ts`) | `/api/basketball/leagues/*`, `/basketball` pages                               |
| Operator                 | `x-admin-secret` header carrying `ADMIN_SECRET`                                                                    | `isAdminRequest` (`src/lib/adminAuth.ts`)                                                  | queue and worker control plane                                                 |
| Scheduler                | `Authorization: Bearer $CRON_SECRET`                                                                               | `isCronRequestAuthorized` (`src/lib/cronAuth.ts`)                                          | `/api/cron/*`                                                                  |
| Local development        | non-production only, both dev-auth flags true                                                                      | `isServerDevelopmentAuthEnabled` (`src/lib/devAuth.ts`)                                    | scripted identity `statly-dev-tester`                                          |

Each tier above Public resolves identity at the transport boundary and then calls shared server logic
that owns league, season, and membership scope. A verified Firebase UID never implies membership,
commissioner rights, roster ownership, or waiver eligibility.

`src/lib/serverAuth.ts` resolves a credential Firebase rejects (expired, revoked, malformed, or
belonging to a disabled or deleted user) to no identity. A verification that could not run, such as
Firebase Admin being unreachable or misconfigured, rejects instead: pages show the error boundary and
routes fail with a server error, rather than sending a signed-in browser to `/login` and back.
An ID token that passed the full check (signature and revocation) is trusted again for up to one
minute (never past its own expiry), so revoking or disabling a user takes effect within a minute
while pages do not call Firebase on every request.

A browser the server sends to `/login` while Firebase still holds a cached ID token (valid for up to
an hour after the account is revoked or disabled) does not bounce straight back. `AuthForm` forces a
token refresh first: a refresh Firebase refuses signs the browser out and shows "Your session ended.
Sign in again."; a refresh that could not run (offline) keeps the session and offers a retry. A
browser sent back to `/login` for the same destination within 10 seconds of the last automatic
redirect is signed out the same way, so a fresh token the server still rejects cannot loop. The
signed-in app shell (`AppLayout`) clears that record when it renders, so only a server bounce back
to `/login` before the destination page renders counts; a healthy user who opens `/login` twice in
quick succession is redirected both times (`src/lib/loginLoopGuard.ts`).

Each Statly host keeps its own sign-in, so signing in or out on one does not change the other. A
sign-in page with no destination opens the tipping hub on the Tipping host and the dashboard elsewhere
(`src/lib/authEntry.ts`).

A sign-in that lapses while a page is open is recovered in the browser by one handler,
`fetchWithSignInRecovery` (`src/lib/authenticatedFetch.ts`), which both `authenticatedFetch` and
`fetchApi` use. On a 401 it forces a fresh Firebase ID token (requests refused together share one
refresh) and sends the request exactly once more; routes authenticate before doing any work, so the
refused request changed nothing. A second 401, a refresh Firebase refuses, or no signed-in user marks
the sign-in as expired (`src/lib/signInExpiry.ts`). `AppLayout` then shows one notice, "Your sign-in
has expired", whose "Sign in again" link goes to `/login?next=<current path and query>`. While it is
expired a 401 is not retried and background polls such as the Trade Centre catch-up skip their
ticks. A successful credentialed response, a fresh sign-in or a sign-out clears it. A caller that
sets its own `Authorization` header is not retried.

## League roles

`LeagueRole` has two values: `OWNER` and `MANAGER`. `MANAGER` is the ordinary participant, the team
manager. Delegated league administration is not a role value; it is the `LeagueMember.isCoCommissioner`
flag, which only the owner can set, on the commissioner page. The canonical owner is `League.ownerId`,
independent of membership rows.

Membership counts as active when `isActive` is true and `status` is not `declined`, `inactive`, or
`removed`.

## Manager rule

The Prisma authority resolves a caller through `getLeagueMembershipAccess`:

- `isMember` requires an active Prisma membership. A league with no Prisma row, or a user with no
  active Prisma membership, is not a member. Firestore member and league documents never decide
  membership, role, or the member list (`src/lib/leagueMembership.ts` lists members from Prisma
  only).
- The league owner gets no exception. An owner without an active membership has no team and is refused
  like any other non-member; only the wording differs when they save team settings (404, no team to
  edit). It happens only when the owner deletes their account and nobody is left
  to take the league over.
- `memberId` is always present for a member and never for a non-member, so a route acts on that id and
  never on the user id.
- `canManage` is `league.ownerId === userId || member.isCoCommissioner`. The membership `role` value
  is not consulted.

## Non-members on league pages

League APIs refuse a signed-in non-member with 403, and a league that does not exist gets the same
403, because the membership check runs before the league is loaded. League pages
(`/leagues/[id]` and its tabs, `/leagues/[id]/social`, `/leagues/[id]/teams/[memberId]`) render
`src/components/league/NotLeagueMember.tsx` for that refusal instead of an error. It says the viewer
is not in this league without naming it, so a missing league and a private league look identical,
and offers the viewer's own leagues (`loadMemberLeagueOptions`, or `/leagues` when they have none),
the invite-code join at `/leagues/join`, and `/leagues/new`. Statly has no public league directory or
open join: `League.visibility` is stored at creation but nothing lists or joins by it, so the page
offers no public league. The retired `/leaderboard?league=` redirect only ever lands on a league the
viewer is in.

The reports page (`/leagues/[id]/social/reports`) needs the League manager tier and answers 404 to
everyone else, members included. Its API refuses them with 403 like the rest of league social. A
manager who wrote the reported content is left out of that one case: it is missing from their list
and count, and resolving it answers 404.

Blocking a coach (`POST /api/leagues/[id]/social/blocks`) needs an active membership of the league the
member id belongs to, and the block then holds between the two accounts in every league. An account
lists and lifts only its own blocks (`/api/account/blocks`); someone else's block id answers 404. What a
block hides is in [realtime](realtime.md#reports-blocks-and-refused-words).

One further implementation of the same decision exists and must stay consistent:

- `src/server/leagues/trades/tradeService.ts` computes `isCommissioner` inline as
  `league.ownerId === userId || member.isCoCommissioner`.

## Basketball profiles

A fantasy basketball league profile is private to the user who created it. It has no members or
roles: the only rule is `BasketballLeague.ownerId === userId`. Every query in
`src/server/basketball/leagues` filters by owner, and every team, roster spot and matchup read or
write is also scoped to the league id. Someone else's league answers 404 exactly like a league that
does not exist, from the API and from pages (`loadOwnedBasketballLeague` returns null and the page
calls `notFound()`), so a profile's existence never leaks. The global `Nba*` reference tables hold no
user data; player search only needs a signed-in user.

## Firestore client access

Browser clients never write league state to Firestore. `firestore.rules` grants signed-in clients
reads of the league projection they belong to and writes only to their own `users/{uid}` documents
(dashboard settings). Every league path, including rosters, lineups and member documents, is
`allow write: if false`; only server code writes the projection, through the Admin SDK.
`tests/unit/firestoreRulesArchitecture.test.ts` fails if any other path gains a client write grant.
Rules and indexes reach Firebase only on the next `firebase deploy`.

## Rules for changes

- Authorize at the data boundary; reject changes that authorize only in UI or route code.
- Derive the acting user from the verified credential. Never accept a client-supplied user or member
  identifier as an authorization input.
- Scope every query, cache key, event, and write to the league and season of the resolved context.
- Keep operator and scheduler credentials out of league role logic; they authorize infrastructure
  actions, not competition state.
- Preserve fail-closed behaviour: an unset credential denies access. The one exception is the Local
  development tier: with both dev-auth flags on outside production, a request carrying no credential
  at all is the scripted tester `statly-dev-tester` (`getDevelopmentUserId` in `src/lib/serverAuth.ts`);
  any supplied but invalid credential is still refused.

## Testing

Local credentials, helper commands, and the automated contract are documented in
[secured endpoint testing](../development/testing.md).
