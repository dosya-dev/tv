import { ApiError, isApiError } from "./errors";
import type { StoredSession, TokenResponse } from "./types";

/** Where the session lives. The app backs this with the platform secure store. */
export interface SessionStore {
  load(): Promise<StoredSession | null>;
  save(session: StoredSession): Promise<void>;
  clear(): Promise<void>;
}

export type SignOutReason = "user" | "revoked" | "refresh_rejected";

export interface SessionManagerOptions {
  store: SessionStore;
  /** POST /api/auth/tv/token grant_type=refresh_token. Throws ApiError. */
  refresh: (refreshToken: string) => Promise<TokenResponse>;
  now?: () => number;
  /** Refresh ahead of expiry for ordinary requests. Default 60 s. */
  requestSkewMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

export function sessionFromTokens(t: TokenResponse, now: number, previous?: StoredSession | null): StoredSession {
  return {
    accessToken: t.access_token,
    // Rotation: a refresh response always carries the next refresh token, but
    // keep the old one if a server ever omits it rather than losing the session.
    refreshToken: t.refresh_token || previous?.refreshToken || "",
    expiresAt: now + Math.max(0, t.expires_in) * 1000,
    user: t.user ?? previous?.user ?? null,
  };
}

/**
 * Owns the token pair. Rules (TV-APP-PLAN.md §6 "Token expiry is not sign-out"):
 * - A network failure during refresh never signs out; the error is thrown as
 *   kind "network" and the session is kept.
 * - Only a rejected refresh token (invalid_grant / 401) or a confirmed
 *   revocation clears the session.
 * - Concurrent refreshes share one request (refresh tokens rotate, so two
 *   parallel refreshes would race and the loser would look revoked).
 */
export class SessionManager {
  private session: StoredSession | null = null;
  private loaded = false;
  private inflight: Promise<StoredSession> | null = null;
  private listeners = new Set<(s: StoredSession | null, reason?: SignOutReason) => void>();
  private readonly now: () => number;
  private readonly skew: number;

  constructor(private readonly opts: SessionManagerOptions) {
    this.now = opts.now ?? Date.now;
    this.skew = opts.requestSkewMs ?? 60_000;
    this.sleep = opts.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  private readonly sleep: (ms: number) => Promise<void>;

  async load(): Promise<StoredSession | null> {
    if (!this.loaded) {
      try {
        this.session = await this.opts.store.load();
      } catch {
        this.session = null;
      }
      this.loaded = true;
    }
    return this.session;
  }

  current(): StoredSession | null {
    return this.session;
  }

  subscribe(fn: (s: StoredSession | null, reason?: SignOutReason) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(reason?: SignOutReason) {
    for (const fn of this.listeners) fn(this.session, reason);
  }

  async setFromTokens(t: TokenResponse): Promise<StoredSession> {
    const s = sessionFromTokens(t, this.now(), this.session);
    this.session = s;
    this.loaded = true;
    try {
      await this.opts.store.save(s);
    } catch {
      // A store that can't write (e.g. no keychain access) costs sign-in on
      // the next launch, not this one: the session stays usable in memory.
    }
    this.emit();
    return s;
  }

  /** A token good for at least `minValidMs` more, refreshing if needed. */
  async accessToken(minValidMs = this.skew): Promise<string> {
    const s = await this.load();
    if (!s) throw new ApiError("signed_out", { message: "No session" });
    if (s.expiresAt - this.now() > minValidMs) return s.accessToken;
    return (await this.refresh()).accessToken;
  }

  /** Refresh now (single flight). */
  refresh(): Promise<StoredSession> {
    if (this.inflight) return this.inflight;
    const run = async (): Promise<StoredSession> => {
      const s = await this.load();
      if (!s) throw new ApiError("signed_out", { message: "No session" });
      try {
        let t: TokenResponse;
        try {
          t = await this.opts.refresh(s.refreshToken);
        } catch (e) {
          // 503 temporarily_unavailable: the server is finishing a concurrent
          // refresh of this same token (contract §1). Wait and try once more;
          // never treat it as a sign-out.
          if (!isApiError(e) || e.kind !== "server" || e.code !== "temporarily_unavailable") throw e;
          await this.sleep(Math.min(5_000, Math.max(500, e.retryAfterMs ?? 1_000)));
          t = await this.opts.refresh(s.refreshToken);
        }
        return await this.setFromTokens(t);
      } catch (e) {
        if (isApiError(e) && isRejectedRefresh(e)) {
          await this.clearLocal("refresh_rejected");
          throw new ApiError("signed_out", { status: e.status, code: e.code, message: "Refresh token rejected" });
        }
        // Network, 5xx, 429: keep the session and let the caller retry.
        throw isApiError(e) ? e : new ApiError("network", { message: String(e) });
      }
    };
    this.inflight = run().finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  /** Wipe the session locally (the server-side revoke is the caller's job). */
  async clearLocal(reason: SignOutReason): Promise<void> {
    this.session = null;
    this.loaded = true;
    try {
      await this.opts.store.clear();
    } finally {
      this.emit(reason);
    }
  }
}

export function isRejectedRefresh(e: ApiError): boolean {
  if (e.kind === "oauth") return e.code === "invalid_grant" || e.code === "invalid_client" || e.code === "access_denied";
  return e.kind === "unauthorized" || e.kind === "signed_out";
}
