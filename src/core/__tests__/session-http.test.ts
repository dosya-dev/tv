import { describe, expect, it, vi } from "vitest";
import { DosyaTvApi } from "../api";
import { ApiError } from "../errors";
import { HttpClient } from "../http";
import { SessionManager, type SessionStore } from "../session";
import type { StoredSession, TokenResponse } from "../types";

function memStore(initial: StoredSession | null = null): SessionStore & { value: StoredSession | null } {
  const s = {
    value: initial,
    load: async () => s.value,
    save: async (v: StoredSession) => {
      s.value = v;
    },
    clear: async () => {
      s.value = null;
    },
  };
  return s;
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const tok = (n: number): TokenResponse => ({ access_token: `dosm_${n}`, token_type: "Bearer", expires_in: 3600, refresh_token: `r${n}`, scope: "tv" });

describe("SessionManager", () => {
  const NOW = 10_000_000;

  it("refreshes when the token is near expiry, and shares one request between callers", async () => {
    const store = memStore({ accessToken: "dosm_0", refreshToken: "r0", expiresAt: NOW + 30_000, user: null });
    const refresh = vi.fn(async () => tok(1));
    const sm = new SessionManager({ store, refresh, now: () => NOW });
    const [a, b] = await Promise.all([sm.accessToken(), sm.accessToken()]);
    expect(a).toBe("dosm_1");
    expect(b).toBe("dosm_1");
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledWith("r0");
    expect(store.value?.refreshToken).toBe("r1");
    expect(store.value?.expiresAt).toBe(NOW + 3_600_000);
  });

  it("keeps the session when refresh fails on the network (expiry is not sign-out)", async () => {
    const store = memStore({ accessToken: "dosm_0", refreshToken: "r0", expiresAt: NOW - 1, user: null });
    const sm = new SessionManager({ store, refresh: async () => { throw new ApiError("network"); }, now: () => NOW });
    const signedOut = vi.fn();
    sm.subscribe((s, reason) => { if (!s) signedOut(reason); });
    await expect(sm.accessToken()).rejects.toMatchObject({ kind: "network" });
    expect(store.value).not.toBeNull();
    expect(signedOut).not.toHaveBeenCalled();
  });

  it("retries a 503 temporarily_unavailable refresh once, without signing out", async () => {
    const store = memStore({ accessToken: "dosm_0", refreshToken: "r0", expiresAt: NOW - 1, user: null });
    let calls = 0;
    const sleeps: number[] = [];
    const sm = new SessionManager({
      store,
      now: () => NOW,
      sleep: async (ms) => { sleeps.push(ms); },
      refresh: async () => {
        if (calls++ === 0) throw new ApiError("server", { status: 503, code: "temporarily_unavailable", retryAfterMs: 1000 });
        return tok(1);
      },
    });
    expect(await sm.accessToken()).toBe("dosm_1");
    expect(sleeps).toEqual([1000]);
  });

  it("keeps the session on a 429 from the refresh grant", async () => {
    const store = memStore({ accessToken: "dosm_0", refreshToken: "r0", expiresAt: NOW - 1, user: null });
    const sm = new SessionManager({ store, now: () => NOW, refresh: async () => { throw new ApiError("rate_limited", { status: 429, code: "slow_down" }); } });
    await expect(sm.accessToken()).rejects.toMatchObject({ kind: "rate_limited" });
    expect(store.value).not.toBeNull();
  });

  it("signs out when the refresh token is rejected (invalid_grant)", async () => {
    const store = memStore({ accessToken: "dosm_0", refreshToken: "r0", expiresAt: NOW - 1, user: null });
    const sm = new SessionManager({ store, refresh: async () => { throw new ApiError("oauth", { status: 400, code: "invalid_grant" }); }, now: () => NOW });
    const reasons: unknown[] = [];
    sm.subscribe((s, reason) => { if (!s) reasons.push(reason); });
    await expect(sm.accessToken()).rejects.toMatchObject({ kind: "signed_out" });
    expect(store.value).toBeNull();
    expect(reasons).toEqual(["refresh_rejected"]);
  });
});

describe("HttpClient", () => {
  const NOW = 10_000_000;

  function setup(responses: Array<(url: string, init?: RequestInit) => Response>, session?: StoredSession) {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    let i = 0;
    const fetch = async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      const r = responses[i++];
      if (!r) throw new Error("no more responses");
      return r(url, init);
    };
    const http = new HttpClient({ baseUrl: "https://api.example.test/", fetch });
    const api = new DosyaTvApi(http, "dosya-tvos");
    const store = memStore(session ?? { accessToken: "dosm_0", refreshToken: "r0", expiresAt: NOW + 3_600_000, user: null });
    const sm = new SessionManager({ store, refresh: (r) => api.refreshToken(r), now: () => NOW });
    http.attachSession(sm);
    return { http, api, sm, store, calls };
  }

  it("sends the bearer header and parses JSON", async () => {
    const t = setup([() => json(200, { ok: true, user: { id: "u1", name: "Alex Morgan", email: "alex@example.com", avatar_url: null } })]);
    const me = await t.api.me();
    expect(me.name).toBe("Alex Morgan");
    expect(t.calls[0]?.url).toBe("https://api.example.test/api/me");
    expect((t.calls[0]?.init?.headers as Record<string, string>).Authorization).toBe("Bearer dosm_0");
  });

  it("on 401 refreshes once and retries with the new token", async () => {
    const t = setup([() => json(401, { ok: false }), () => json(200, tok(1)), () => json(200, { ok: true, workspaces: [] })]);
    await t.api.workspaces();
    expect(t.calls[1]?.url).toBe("https://api.example.test/api/auth/tv/token");
    expect(t.calls[1]?.init?.body).toBe("grant_type=refresh_token&refresh_token=r0&client_id=dosya-tvos");
    expect((t.calls[2]?.init?.headers as Record<string, string>).Authorization).toBe("Bearer dosm_1");
  });

  it("a second 401 after a good refresh means revoked: clears the session", async () => {
    const t = setup([() => json(401, {}), () => json(200, tok(1)), () => json(401, {})]);
    await expect(t.api.workspaces()).rejects.toMatchObject({ kind: "signed_out" });
    expect(t.store.value).toBeNull();
  });

  it("maps RFC 6749 errors from the token endpoint to oauth errors", async () => {
    const t = setup([() => json(400, { error: "slow_down" })]);
    await expect(t.api.pollDeviceToken("dc")).rejects.toMatchObject({ kind: "oauth", code: "slow_down" });
    expect(t.calls[0]?.init?.body).toBe("grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Adevice_code&device_code=dc&client_id=dosya-tvos");
    expect((t.calls[0]?.init?.headers as Record<string, string>)["Content-Type"]).toBe("application/x-www-form-urlencoded");
  });

  it("token-endpoint 429/503 keep their HTTP kind, the code and Retry-After", async () => {
    const t = setup([
      () => new Response(JSON.stringify({ error: "slow_down" }), { status: 429, headers: { "Retry-After": "30" } }),
      () => new Response(JSON.stringify({ error: "temporarily_unavailable" }), { status: 503 }),
    ]);
    await expect(t.api.pollDeviceToken("dc")).rejects.toMatchObject({ kind: "rate_limited", code: "slow_down", retryAfterMs: 30000 });
    await expect(t.api.refreshToken("r0")).rejects.toMatchObject({ kind: "server", code: "temporarily_unavailable", retryAfterMs: null });
  });

  it("continue-watching poster_url (relative) resolves against the API origin", () => {
    const t = setup([]);
    expect(t.api.absoluteUrl("/api/files/f1/thumb?w=512&version=3")).toBe("https://api.example.test/api/files/f1/thumb?w=512&version=3");
  });

  it("fetch failures become network errors", async () => {
    const t = setup([() => { throw new TypeError("Network request failed"); }]);
    await expect(t.api.me()).rejects.toMatchObject({ kind: "network" });
  });

  it("continue-watching and position degrade to empty on 404 (route not deployed yet)", async () => {
    const t = setup([() => json(404, { ok: false }), () => json(404, { ok: false }), () => json(404, { ok: false })]);
    expect(await t.api.continueWatching()).toEqual([]);
    expect(await t.api.getPosition("f1")).toBeNull();
    expect(await t.api.startPlayback("f1")).toBeNull();
  });

  it("savePosition reports 409 as a conflict with the current record", async () => {
    const current = { revision: 9, position_s: 100, duration_s: 200, state: "in_progress" };
    const t = setup([() => json(409, { current })]);
    const r = await t.api.savePosition("f1", { playback_id: "p", revision: 3, position_s: 10, duration_s: 200 });
    expect(r).toEqual({ conflict: current });
  });

  it("builds thumb and raw URLs", () => {
    const t = setup([]);
    expect(t.api.thumbUrl("f 1", 512)).toBe("https://api.example.test/api/files/f%201/thumb?w=512");
    expect(t.api.rawUrl("abc")).toBe("https://api.example.test/api/files/abc/raw");
  });
});
