/**
 * Auth cache refresh rule (spec 0010 session state): cached screens are
 * refetched when a new session begins — sign in, verify, or a stored
 * session restored at launch. A proactive access-token refresh keeps
 * the same session id and must not refetch every screen.
 */
export function shouldRefreshForSession(
  previousSessionId: string | null,
  nextSessionId: string,
): boolean {
  return previousSessionId !== nextSessionId;
}
