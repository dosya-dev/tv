import { describe, expect, it } from "vitest";
import { ApiError } from "../errors";
import { networkBackoffMs, runDeviceFlow, splitUserCode, type DeviceFlowState } from "../deviceAuth";
import type { DeviceAuthStart, TokenResponse } from "../types";

const START: DeviceAuthStart = {
  device_code: "dc",
  user_code: "KDTR-9WMX",
  verification_uri: "https://dosya.dev/tv",
  verification_uri_complete: "https://app.dosya.dev/tv?code=KDTR-9WMX",
  expires_in: 600,
  interval: 5,
};
const TOKENS: TokenResponse = { access_token: "dosm_a", token_type: "Bearer", expires_in: 3600, refresh_token: "r1", scope: "tv" };
const oauth = (code: string) => new ApiError("oauth", { status: 400, code });

/** A fake clock: sleep advances time instantly and records each wait. */
function harness(pollResults: Array<TokenResponse | Error>, start: DeviceAuthStart = START) {
  let t = 1_000_000;
  const waits: number[] = [];
  const states: DeviceFlowState[] = [];
  let polls = 0;
  const deps = {
    start: async () => start,
    poll: async () => {
      const r = pollResults[polls++];
      if (r === undefined) throw oauth("authorization_pending");
      if (r instanceof Error) throw r;
      return r;
    },
    onState: (s: DeviceFlowState) => states.push(s),
    now: () => t,
    sleep: async (ms: number) => {
      waits.push(ms);
      t += ms;
    },
  };
  return { deps, waits, states, get polls() { return polls; } };
}

describe("runDeviceFlow", () => {
  it("polls at the server interval until approved", async () => {
    const h = harness([oauth("authorization_pending"), oauth("authorization_pending"), TOKENS]);
    const end = await runDeviceFlow(h.deps);
    expect(end).toEqual({ status: "approved", tokens: TOKENS });
    expect(h.waits).toEqual([5000, 5000, 5000]);
  });

  it("adds 5 s to the interval for every later poll after slow_down, cumulatively", async () => {
    const h = harness([oauth("slow_down"), oauth("authorization_pending"), oauth("slow_down"), oauth("authorization_pending"), TOKENS]);
    await runDeviceFlow(h.deps);
    expect(h.waits).toEqual([5000, 10000, 10000, 15000, 15000]);
  });

  it("backs off exponentially on network errors, then returns to the interval", async () => {
    const net = () => new ApiError("network");
    const h = harness([net(), net(), net(), oauth("authorization_pending"), TOKENS], START);
    await runDeviceFlow({ ...h.deps, backoffBaseMs: 2000 });
    // poll1 at 5s fails -> next wait 5+2, then 5+4, then 5+8, then success path resets.
    expect(h.waits).toEqual([5000, 7000, 9000, 13000, 5000]);
    expect(h.states.some((s) => s.status === "waiting" && s.networkTrouble)).toBe(true);
  });

  it("treats a 429 slow_down (rate limit) like slow_down and honours Retry-After", async () => {
    const limited = new ApiError("rate_limited", { status: 429, code: "slow_down", retryAfterMs: 30_000 });
    const h = harness([limited, oauth("authorization_pending"), TOKENS]);
    const end = await runDeviceFlow(h.deps);
    expect(end.status).toBe("approved");
    // poll at 5 s -> 429: interval becomes 10 s, plus the rest of Retry-After (30 - 10).
    expect(h.waits).toEqual([5000, 20000, 10000, 10000]);
  });

  it("stops at expired_token", async () => {
    const h = harness([oauth("authorization_pending"), oauth("expired_token")]);
    expect((await runDeviceFlow(h.deps)).status).toBe("expired");
  });

  it("expires locally when the code's lifetime passes without polling past it", async () => {
    const h = harness([], { ...START, expires_in: 12 });
    const end = await runDeviceFlow(h.deps);
    expect(end.status).toBe("expired");
    expect(h.polls).toBe(2); // at 5 s and 10 s; the 15 s tick is past 12 s
  });

  it("reports access_denied as denied", async () => {
    const h = harness([oauth("access_denied")]);
    expect((await runDeviceFlow(h.deps)).status).toBe("denied");
  });

  it("treats invalid_grant as a terminal error", async () => {
    const h = harness([oauth("invalid_grant")]);
    const end = await runDeviceFlow(h.deps);
    expect(end.status).toBe("error");
  });

  it("retries the start request on network errors", async () => {
    let calls = 0;
    const h = harness([TOKENS]);
    h.deps.start = async () => {
      if (calls++ < 2) throw new ApiError("network");
      return START;
    };
    expect((await runDeviceFlow(h.deps)).status).toBe("approved");
    expect(calls).toBe(3);
  });

  it("rejects when aborted", async () => {
    const ac = new AbortController();
    const h = harness([]);
    const deps = { ...h.deps, signal: ac.signal, sleep: async () => { ac.abort(); } };
    await expect(runDeviceFlow(deps)).rejects.toThrow("aborted");
  });
});

describe("helpers", () => {
  it("networkBackoffMs doubles and caps", () => {
    expect([1, 2, 3, 10].map((n) => networkBackoffMs(n, 2000, 60000))).toEqual([2000, 4000, 8000, 60000]);
  });
  it("splitUserCode", () => {
    expect(splitUserCode("kdtr-9wmx")).toEqual(["KDTR", "9WMX"]);
    expect(splitUserCode("KDTR9WMX")).toEqual(["KDTR", "9WMX"]);
  });
});
