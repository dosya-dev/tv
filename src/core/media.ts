import type { FileItem } from "./types";

/**
 * What the TV shows and what it can play. Until the M0/M6 compatibility
 * matrix exists this is a conservative first table: containers the platform
 * player is documented to handle. Codec-level preflight needs metadata the
 * listing doesn't carry yet, so runtime player errors are always handled too.
 */

export type MediaKind = "photo" | "video" | "other";
export type TvPlatform = "tvos" | "androidtv" | "firetv";

const PHOTO_EXT = new Set([
  "jpg", "jpeg", "png", "webp", "gif", "heic", "heif", "avif", "bmp", "tif", "tiff",
  // RAW: the server decoder handles some; a 415 from thumb means it can't.
  "dng", "cr2", "cr3", "nef", "arw", "orf", "rw2", "raf", "pef", "srw",
]);
const VIDEO_EXT = new Set(["mp4", "m4v", "mov", "mkv", "webm", "avi", "3gp", "mts", "m2ts", "ts", "wmv", "flv", "mpg", "mpeg"]);

export function extOf(f: Pick<FileItem, "name" | "extension">): string {
  if (f.extension) return f.extension.replace(/^\./, "").toLowerCase();
  const i = f.name.lastIndexOf(".");
  return i >= 0 ? f.name.slice(i + 1).toLowerCase() : "";
}

export function mediaKind(f: Pick<FileItem, "name" | "extension" | "mime_type">): MediaKind {
  const mime = (f.mime_type || "").toLowerCase();
  const ext = extOf(f);
  if (mime.startsWith("image/") && mime !== "image/svg+xml") return "photo";
  if (mime.startsWith("video/")) return "video";
  if (PHOTO_EXT.has(ext)) return "photo";
  if (VIDEO_EXT.has(ext)) return "video";
  return "other";
}

/** Containers each platform's native player opens. */
const PLAYABLE_CONTAINERS: Record<TvPlatform, Set<string>> = {
  // AVPlayer: MP4/MOV/M4V (+ 3GP). No MKV/WebM/AVI.
  tvos: new Set(["mp4", "m4v", "mov", "3gp"]),
  // ExoPlayer (Media3): MP4, MKV, WebM, TS, 3GP. Codec support still varies by device.
  androidtv: new Set(["mp4", "m4v", "mov", "mkv", "webm", "3gp", "ts", "mts", "m2ts"]),
  firetv: new Set(["mp4", "m4v", "mov", "mkv", "webm", "3gp", "ts"]),
};

export type Playability = "playable" | "unsupported";

export function videoPlayability(f: Pick<FileItem, "name" | "extension" | "mime_type">, platform: TvPlatform): Playability {
  const ext = extOf(f);
  if (PLAYABLE_CONTAINERS[platform].has(ext)) return "playable";
  const mime = (f.mime_type || "").toLowerCase();
  if (!ext && (mime === "video/mp4" || mime === "video/quicktime")) return "playable";
  return "unsupported";
}

/** Thumbnail width for a tile of `tilePx` device pixels. The API serves 128/256/512/1600. */
export function tileThumbWidth(tilePx: number): 256 | 512 {
  return tilePx > 256 ? 512 : 256;
}

export const FULLSCREEN_PHOTO_WIDTH = 1600 as const;

/** Split a folder page into what the TV shows and a count of what it hides. */
export function partitionForTv<T extends Pick<FileItem, "name" | "extension" | "mime_type">>(files: T[]): { media: T[]; hidden: number } {
  const media: T[] = [];
  let hidden = 0;
  for (const f of files) {
    if (mediaKind(f) === "other") hidden++;
    else media.push(f);
  }
  return { media, hidden };
}
