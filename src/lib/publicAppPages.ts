/** Pages in the signed-in app that a signed-out visitor may open. Query strings are not part of the path. */
const PUBLIC_APP_PAGES: ReadonlySet<string> = new Set([
  '/help',
  // A signed-out invitee sees a welcome card here; joining still needs a session.
  '/leagues/join',
  '/drafts/practice',
  '/move-your-league',
]);

export function isPublicAppPage(pathname: string): boolean {
  return PUBLIC_APP_PAGES.has(pathname);
}
