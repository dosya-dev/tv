import { ApiError, isApiError } from "./errors";
import type { DeviceAuthStart, TokenResponse } from "./types";

/**
 * RFC 8628 device sign-in, as a plain async state machine.
 *
 *   starting -> waiting -> approved
 *                      \-> expired   (expired_token, or the code's lifetime passed)
 *                      \-> denied    (access_denied)
 *                      \-> error     (invalid_grant / invalid_client / unexpected)
 *
 * Polling rules (§3.5): never faster than `interval`; on slow_down add 5 s to
 * the interval for every later poll in this flow; on a network error or
 * timeout back off exponentially before the next poll.
 */

export type DeviceFlowState =
  | { status: "starting" }
  | { status: "waiting"; start: DeviceAuthStart; expiresAt: number; intervalMs: number; networkTrouble: boolean }
  | { status: "approved"; tokens: TokenResponse }
  | { status: "expired" }
  | { status: "denied" }
  | { status: "error"; error: ApiError };

export interface DeviceFlowDeps {
  start: () => Promise<DeviceAuthStart>;
  poll: (deviceCode: string) => Promise<TokenResponse>;
  onState: (s: DeviceFlowState) => void;
  now?: () => number;
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  signal?: AbortSignal;
  /** First network back-off step. Default 2 s, doubling, capped at maxBackoffMs. */
  backoffBaseMs?: number;
  maxBackoffMs?: number;
}

export const SLOW_DOWN_STEP_MS = 5_000;

export function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error("aborted"));
    const t = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(new Error("aborted"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/** Network back-off for the n-th consecutive failure (n >= 1). */
export function networkBackoffMs(n: number, base = 2_000, max = 60_000): number {
  return Math.min(max, base * 2 ** Math.max(0, n - 1));
}

/**
 * Run one flow to its end. Resolves with the final state (approved / expired /
 * denied / error); rejects only when aborted.
 */
export async function runDeviceFlow(d: DeviceFlowDeps): Promise<DeviceFlowState> {
  const now = d.now ?? Date.now;
  const sleep = d.sleep ?? defaultSleep;
  const base = d.backoffBaseMs ?? 2_000;
  const maxBackoff = d.maxBackoffMs ?? 60_000;
  const emit = (s: DeviceFlowState) => {
    if (!d.signal?.aborted) d.onState(s);
    return s;
  };
  const checkAbort = () => {
    if (d.signal?.aborted) throw new Error("aborted");
  };

  emit({ status: "starting" });
  let start: DeviceAuthStart;
  for (let attempt = 1; ; attempt++) {
    try {
      start = await d.start();
      break;
    } catch (e) {
      checkAbort();
      const err = isApiError(e) ? e : new ApiError("network", { message: String(e) });
      if (err.kind !== "network" && err.kind !== "server" && err.kind !== "rate_limited") return emit({ status: "error", error: err });
      await sleep(Math.max(err.retryAfterMs ?? 0, networkBackoffMs(attempt, base, maxBackoff)), d.signal);
    }
  }
  checkAbort();

  const expiresAt = now() + start.expires_in * 1000;
  let intervalMs = Math.max(1, start.interval || 5) * 1000;
  let failures = 0;
  emit({ status: "waiting", start, expiresAt, intervalMs, networkTrouble: false });

  for (;;) {
    const wait = intervalMs + (failures > 0 ? networkBackoffMs(failures, base, maxBackoff) : 0);
    await sleep(wait, d.signal);
    checkAbort();
    if (now() >= expiresAt) return emit({ status: "expired" });

    try {
      const tokens = await d.poll(start.device_code);
      checkAbort();
      return emit({ status: "approved", tokens });
    } catch (e) {
      checkAbort();
      const err = isApiError(e) ? e : new ApiError("network", { message: String(e) });
      if (err.kind === "rate_limited") {
        // 429 slow_down (rate limit, contract §1): slow down like a 400
        // slow_down, and wait at least Retry-After before the next poll.
        intervalMs += SLOW_DOWN_STEP_MS;
        if (err.retryAfterMs && err.retryAfterMs > intervalMs) await sleep(err.retryAfterMs - intervalMs, d.signal);
        emit({ status: "waiting", start, expiresAt, intervalMs, networkTrouble: false });
        continue;
      }
      if (err.kind === "network" || err.kind === "server") {
        failures++;
        emit({ status: "waiting", start, expiresAt, intervalMs, networkTrouble: true });
        continue;
      }
      const hadTrouble = failures > 0;
      failures = 0;
      if (err.kind === "oauth") {
        switch (err.code) {
          case "authorization_pending":
            if (hadTrouble) emit({ status: "waiting", start, expiresAt, intervalMs, networkTrouble: false });
            continue;
          case "slow_down":
            intervalMs += SLOW_DOWN_STEP_MS;
            emit({ status: "waiting", start, expiresAt, intervalMs, networkTrouble: false });
            continue;
          case "access_denied":
            return emit({ status: "denied" });
          case "expired_token":
            return emit({ status: "expired" });
          default:
            return emit({ status: "error", error: err });
        }
      }
      return emit({ status: "error", error: err });
    }
  }
}

/** "KDTR9WMX" or "kdtr-9wmx" -> ["KDTR", "9WMX"]. */
export function splitUserCode(code: string): [string, string] {
  const clean = code.replace(/[^0-9a-z]/gi, "").toUpperCase();
  const mid = Math.ceil(clean.length / 2);
  return [clean.slice(0, mid), clean.slice(mid)];
}
