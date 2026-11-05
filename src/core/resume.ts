import type { PositionRecord } from "./types";

/** Contract §3. Saves every 15 s while playing, and on pause/exit. */
export const SAVE_EVERY_MS = 15_000;
/** Below this we don't offer "Resume from". */
export const MIN_RESUME_S = 10;
/** Within the last 5 % the server marks the record completed. */
export const COMPLETED_FRACTION = 0.95;

export function shouldOfferResume(r: PositionRecord | null | undefined): r is PositionRecord {
  if (!r) return false;
  if (r.state === "completed") return false;
  if (!(r.position_s >= MIN_RESUME_S)) return false;
  if (r.duration_s > 0 && r.position_s >= r.duration_s * COMPLETED_FRACTION) return false;
  return true;
}

export interface ResumePort {
  start(fileId: string): Promise<PositionRecord | null>;
  save(
    fileId: string,
    body: { playback_id: string; revision: number; position_s: number; duration_s: number },
  ): Promise<{ revision: number } | { conflict: PositionRecord | null } | { gone: true }>;
}

/**
 * One playback session's resume record. After a 409 (another TV took over,
 * or the record is completed) the save is dropped, not retried, and this
 * session stops saving: it never adopts the newer revision. Saving resumes
 * only after a new start action, which is a new tracker.
 */
export class ResumeTracker {
  private playbackId: string | null = null;
  private revision = 0;
  private stopped = false;
  private saving: Promise<void> | null = null;
  private lastSaved = -1;
  conflict: PositionRecord | null = null;

  constructor(private readonly port: ResumePort, readonly fileId: string) {}

  /** POST position/start. Returns the saved record, or null if resume is unavailable. */
  async begin(): Promise<PositionRecord | null> {
    try {
      const r = await this.port.start(this.fileId);
      if (!r || !r.playback_id) {
        this.stopped = true;
        return r;
      }
      this.playbackId = r.playback_id;
      this.revision = r.revision;
      return r;
    } catch {
      // Network trouble at start: play anyway, just without saving.
      this.stopped = true;
      return null;
    }
  }

  get active(): boolean {
    return !this.stopped && this.playbackId !== null;
  }

  /** Save if active and the position moved. Never throws. */
  save(positionS: number, durationS: number, force = false): Promise<void> {
    if (!this.active) return Promise.resolve();
    const pos = Math.max(0, Math.floor(positionS));
    if (!force && pos === this.lastSaved) return Promise.resolve();
    if (this.saving) return this.saving; // one at a time; the next tick catches up
    const playbackId = this.playbackId as string;
    this.saving = (async () => {
      try {
        const r = await this.port.save(this.fileId, { playback_id: playbackId, revision: this.revision, position_s: pos, duration_s: Math.max(0, Math.floor(durationS)) });
        if ("revision" in r) {
          this.revision = r.revision;
          this.lastSaved = pos;
        } else if ("conflict" in r) {
          this.conflict = r.conflict;
          this.stopped = true;
        } else {
          this.stopped = true;
        }
      } catch {
        // Network: drop this save; the next periodic save tries again.
      } finally {
        this.saving = null;
      }
    })();
    return this.saving;
  }
}
