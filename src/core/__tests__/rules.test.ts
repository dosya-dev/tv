import { describe, expect, it } from "vitest";
import { resolveApiBaseUrl } from "../config";
import { ApiError, userMessage } from "../errors";
import { countdown, formatClock, formatDuration, initials, timeLeft } from "../format";
import { mediaKind, partitionForTv, tileThumbWidth, videoPlayability } from "../media";
import { classifyProbe, decideTokenAction, REFRESH_LEAD_MS, SWAP_DEADLINE_MS } from "../playbackAuth";
import { ResumeTracker, shouldOfferResume, type ResumePort } from "../resume";

const f = (name: string, mime = "") => ({ name, extension: null, mime_type: mime });

describe("media", () => {
  it("classifies by mime, then extension", () => {
    expect(mediaKind(f("a.heic"))).toBe("photo");
    expect(mediaKind(f("x", "image/jpeg"))).toBe("photo");
    expect(mediaKind(f("logo.svg", "image/svg+xml"))).toBe("other");
    expect(mediaKind(f("clip.MOV"))).toBe("video");
    expect(mediaKind(f("notes.pdf", "application/pdf"))).toBe("other");
  });

  it("tvOS refuses MKV/WebM; Android TV opens them", () => {
    expect(videoPlayability(f("trip.mkv"), "tvos")).toBe("unsupported");
    expect(videoPlayability(f("trip.mkv"), "androidtv")).toBe("playable");
    expect(videoPlayability(f("beach.mp4"), "tvos")).toBe("playable");
    expect(videoPlayability(f("old.avi"), "androidtv")).toBe("unsupported");
  });

  it("partitions a folder and counts what it hides", () => {
    const r = partitionForTv([f("a.jpg"), f("b.pdf"), f("c.mp4"), f("d.docx")]);
    expect(r.media.map((x) => x.name)).toEqual(["a.jpg", "c.mp4"]);
    expect(r.hidden).toBe(2);
  });

  it("thumb widths", () => {
    expect(tileThumbWidth(212)).toBe(256);
    expect(tileThumbWidth(424)).toBe(512);
  });
});

describe("decideTokenAction", () => {
  const exp = 1_000_000_000;
  it("does nothing early", () => {
    expect(decideTokenAction({ now: exp - REFRESH_LEAD_MS - 1, sourceExpiresAt: exp, latestExpiresAt: exp, graceful: false })).toBe("none");
  });
  it("refreshes 10 minutes before expiry", () => {
    expect(decideTokenAction({ now: exp - REFRESH_LEAD_MS, sourceExpiresAt: exp, latestExpiresAt: exp, graceful: false })).toBe("refresh");
  });
  it("with a newer token, waits for a graceful moment", () => {
    expect(decideTokenAction({ now: exp - 5 * 60_000, sourceExpiresAt: exp, latestExpiresAt: exp + 3_600_000, graceful: false })).toBe("wait_for_graceful");
    expect(decideTokenAction({ now: exp - 5 * 60_000, sourceExpiresAt: exp, latestExpiresAt: exp + 3_600_000, graceful: true })).toBe("swap");
  });
  it("swaps anyway at the 2-minute deadline", () => {
    expect(decideTokenAction({ now: exp - SWAP_DEADLINE_MS, sourceExpiresAt: exp, latestExpiresAt: exp + 3_600_000, graceful: false })).toBe("swap");
  });
});

describe("classifyProbe", () => {
  it("maps the raw probe to the plan §6 rows", () => {
    expect(classifyProbe(401, true)).toBe("token");
    expect(classifyProbe(404, false)).toBe("gone");
    expect(classifyProbe(429, false)).toBe("rate_limited");
    expect(classifyProbe(206, false)).toBe("format");
    expect(classifyProbe(206, true)).toBe("network");
    expect(classifyProbe(null, true)).toBe("network");
    expect(classifyProbe(503, false)).toBe("network");
  });
});

describe("resume", () => {
  it("offers resume only for in-progress records past 10 s and before the last 5 %", () => {
    expect(shouldOfferResume(null)).toBe(false);
    expect(shouldOfferResume({ revision: 1, position_s: 5, duration_s: 100 })).toBe(false);
    expect(shouldOfferResume({ revision: 1, position_s: 760, duration_s: 2470 })).toBe(true);
    expect(shouldOfferResume({ revision: 1, position_s: 96, duration_s: 100 })).toBe(false);
    expect(shouldOfferResume({ revision: 1, position_s: 50, duration_s: 100, state: "completed" })).toBe(false);
  });

  function port(saveResults: Array<{ revision: number } | { conflict: null } | { gone: true }>, startRecord = { playback_id: "p1", revision: 4, position_s: 0, duration_s: 0 }) {
    const saves: unknown[] = [];
    const p: ResumePort = {
      start: async () => startRecord,
      save: async (_id, body) => {
        saves.push(body);
        return saveResults.shift() ?? { revision: 0 };
      },
    };
    return { p, saves };
  }

  it("saves with the current revision and adopts the server's increment", async () => {
    const { p, saves } = port([{ revision: 5 }, { revision: 6 }]);
    const t = new ResumeTracker(p, "f1");
    await t.begin();
    await t.save(15.7, 100);
    await t.save(30, 100);
    expect(saves).toEqual([
      { playback_id: "p1", revision: 4, position_s: 15, duration_s: 100 },
      { playback_id: "p1", revision: 5, position_s: 30, duration_s: 100 },
    ]);
  });

  it("after a 409 it stops saving for the rest of the session (no adopt, no retry)", async () => {
    const { p, saves } = port([{ conflict: null }]);
    const t = new ResumeTracker(p, "f1");
    await t.begin();
    await t.save(15, 100);
    await t.save(30, 100);
    expect(saves).toHaveLength(1);
    expect(t.active).toBe(false);
  });

  it("is inactive when the position route is missing", async () => {
    const t = new ResumeTracker({ start: async () => null, save: async () => ({ revision: 1 }) }, "f1");
    await t.begin();
    expect(t.active).toBe(false);
  });
});

describe("format + errors + config", () => {
  it("clock and time left", () => {
    expect(formatClock(760)).toBe("12:40");
    expect(formatClock(3850)).toBe("1:04:10");
    expect(timeLeft(0, 28 * 60)).toBe("28 min left");
    expect(timeLeft(0, 64 * 60)).toBe("1 h 4 min left");
    expect(formatDuration(41 * 60)).toBe("41 min");
    expect(countdown(581_000)).toBe("9:41");
    expect(initials("Alex Morgan")).toBe("AM");
  });
  it("user messages follow the plan table", () => {
    expect(userMessage(new ApiError("unsupported"), "video")).toBe("This video's format can't play on this TV");
    expect(userMessage(new ApiError("not_found"), "video")).toBe("This video is no longer available.");
    expect(userMessage(new ApiError("signed_out"))).toBe("You've been signed out on this TV.");
    expect(userMessage(new ApiError("rate_limited"))).toBe("Too many requests. Try again in a moment.");
    expect(userMessage(new ApiError("unsupported"), "photo")).toBe("Can't preview this photo on TV");
  });
  it("api base url", () => {
    expect(resolveApiBaseUrl(undefined)).toBe("https://api.dosya.dev");
    expect(resolveApiBaseUrl("http://192.168.1.20:4321/")).toBe("http://192.168.1.20:4321");
    expect(resolveApiBaseUrl("not a url")).toBe("https://api.dosya.dev");
  });
});
