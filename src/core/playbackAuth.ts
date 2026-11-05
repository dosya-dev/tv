/**
 * When the player's bearer header has to change (TV-APP-PLAN.md §6, "Token
 * expiry is not sign-out"). The header is fixed when a source is created, so:
 *
 * - From REFRESH_LEAD before the source token expires, get a new token.
 * - With a newer token in hand, swap the source at the same position when it
 *   is graceful (paused, or the buffer is full), but no later than
 *   SWAP_DEADLINE before the source token expires - then swap anyway.
 */

export const REFRESH_LEAD_MS = 10 * 60_000;
export const SWAP_DEADLINE_MS = 2 * 60_000;
export const SESSION_CHECK_MS = 60_000;

export type TokenAction = "none" | "refresh" | "wait_for_graceful" | "swap";

export interface TokenActionInput {
  now: number;
  /** Expiry of the token baked into the current player source. */
  sourceExpiresAt: number;
  /** Expiry of the newest token the app holds. */
  latestExpiresAt: number;
  /** Paused, or buffered to the player's limit. */
  graceful: boolean;
}

export function decideTokenAction(i: TokenActionInput): TokenAction {
  const haveNewer = i.latestExpiresAt > i.sourceExpiresAt;
  if (haveNewer) {
    if (i.graceful || i.now >= i.sourceExpiresAt - SWAP_DEADLINE_MS) return "swap";
    return "wait_for_graceful";
  }
  if (i.now >= i.sourceExpiresAt - REFRESH_LEAD_MS) return "refresh";
  return "none";
}

/**
 * The player reports only "error", not why. After a player error we probe
 * `GET raw` with `Range: bytes=0-0` and the current token; the status says
 * which plan §6 row applies.
 */
export type PlaybackFailure = "token" | "signed_out" | "gone" | "rate_limited" | "format" | "network";

export function classifyProbe(status: number | null, hadPlayed: boolean): PlaybackFailure {
  if (status === null) return "network";
  if (status === 401) return "token"; // refresh + recreate at the current position
  if (status === 403 || status === 404 || status === 410) return "gone";
  if (status === 429) return "rate_limited";
  // The bytes are reachable. If this source never got ready, the player can't
  // decode them; if it was already playing, it was a dropped connection.
  if (status === 200 || status === 206) return hadPlayed ? "network" : "format";
  return "network"; // 5xx etc.: retry like a network failure
}

/** Back-off for refresh retries while the buffer lasts: 2 s, 4 s, 8 s ... capped at 30 s. */
export function refreshRetryMs(attempt: number): number {
  return Math.min(30_000, 2_000 * 2 ** Math.max(0, attempt - 1));
}
