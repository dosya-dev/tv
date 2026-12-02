import { ApiError, isApiError } from "./errors";
import type { HttpClient } from "./http";
import type {
  ContinueWatchingItem,
  DeviceAuthStart,
  FileDetail,
  FileItem,
  FileListPage,
  FolderItem,
  LibraryKind,
  LibraryPage,
  Me,
  PositionRecord,
  TokenResponse,
  TvClientId,
  Workspace,
} from "./types";

export const DEVICE_CODE_GRANT = "urn:ietf:params:oauth:grant-type:device_code";
export type ThumbWidth = 256 | 512 | 1600;

/** Treat a 404 (route not deployed yet, or no record) as "nothing". */
async function orNull<T>(p: Promise<T>): Promise<T | null> {
  try {
    return await p;
  } catch (e) {
    if (isApiError(e) && e.kind === "not_found") return null;
    throw e;
  }
}

/**
 * Every route the TV calls lives here, so this class is the list to check
 * against the API's `tv` scope allowlist (docs/TV-API-CONTRACT.md §2).
 */
export class DosyaTvApi {
  constructor(private readonly http: HttpClient, private readonly clientId: TvClientId) {}

  get client(): TvClientId {
    return this.clientId;
  }

  // ── Device sign-in (contract §1, RFC 8628) ────────────────────────────
  startDeviceAuth(deviceModel?: string): Promise<DeviceAuthStart> {
    return this.http.request<DeviceAuthStart>("/api/auth/tv/device", {
      method: "POST",
      auth: false,
      form: { client_id: this.clientId, device_model: deviceModel?.slice(0, 64) },
    });
  }

  pollDeviceToken(deviceCode: string): Promise<TokenResponse> {
    return this.http.request<TokenResponse>("/api/auth/tv/token", {
      method: "POST",
      auth: false,
      form: { grant_type: DEVICE_CODE_GRANT, device_code: deviceCode, client_id: this.clientId },
    });
  }

  refreshToken(refreshToken: string): Promise<TokenResponse> {
    return this.http.request<TokenResponse>("/api/auth/tv/token", {
      method: "POST",
      auth: false,
      form: { grant_type: "refresh_token", refresh_token: refreshToken, client_id: this.clientId },
    });
  }

  /** POST /api/auth/mobile/logout: revokes this TV's token family. Best effort. */
  async logout(accessToken: string | null, refreshToken: string | null): Promise<void> {
    await this.http
      .request("/api/auth/mobile/logout", {
        method: "POST",
        // Not through the auto-refresh path: the server accepts an expired
        // access token here, and the refresh token in the body is enough alone.
        auth: false,
        bearer: accessToken ?? undefined,
        json: refreshToken ? { refresh_token: refreshToken } : {},
        timeoutMs: 8000,
      })
      .catch(() => undefined);
  }

  // ── Account ───────────────────────────────────────────────────────────
  async me(): Promise<Me> {
    const r = await this.http.request<{ ok: true; user: Me }>("/api/me");
    return r.user;
  }

  async workspaces(): Promise<Workspace[]> {
    const r = await this.http.request<{ ok: true; workspaces: Workspace[] }>("/api/workspaces");
    return r.workspaces ?? [];
  }

  // ── Browsing ──────────────────────────────────────────────────────────
  listFolder(p: { workspaceId: string; folderId: string | null; page?: number; perPage?: number; sort?: "newest" | "oldest" | "name_asc" }): Promise<FileListPage> {
    return this.http
      .request<{ ok: true } & FileListPage>("/api/files", {
        query: {
          workspace_id: p.workspaceId,
          folder_id: p.folderId ?? undefined,
          sort: p.sort ?? "newest",
          page: p.page ?? 1,
          per_page: p.perPage ?? 200,
        },
      })
      .then((r) => ({ ...r, folders: r.folders ?? [], files: r.files ?? [], breadcrumbs: r.breadcrumbs ?? [] }));
  }

  library(p: { workspaceId: string; kind: LibraryKind; limit?: number; cursor?: string | null; tzOffsetMin?: number }): Promise<LibraryPage> {
    return this.http.request<{ ok: true } & LibraryPage>("/api/library", {
      query: {
        workspace_id: p.workspaceId,
        kind: p.kind,
        limit: p.limit ?? 60,
        sort: "taken_desc",
        tz_offset: p.tzOffsetMin,
        cursor: p.cursor ?? undefined,
      },
    });
  }

  async favourites(workspaceId: string): Promise<{ files: FileItem[]; folders: FolderItem[] }> {
    type FavFile = { file_id: string; file_name: string; size_bytes: number; mime_type: string; extension: string | null; created_at: number; current_version?: number };
    type FavFolder = { folder_id: string; folder_name: string; created_at: number };
    const r = await this.http.request<{ ok: true; files?: FavFile[]; folders?: FavFolder[] }>("/api/favourites", { query: { workspace_id: workspaceId } });
    return {
      files: (r.files ?? []).map((f) => ({
        id: f.file_id,
        name: f.file_name,
        size_bytes: f.size_bytes,
        mime_type: f.mime_type,
        extension: f.extension,
        created_at: f.created_at,
        current_version: f.current_version,
      })),
      folders: (r.folders ?? []).map((f) => ({ id: f.folder_id, name: f.folder_name, created_at: f.created_at, file_count: 0 })),
    };
  }

  /**
   * Smart Search (AI search): photos and videos matched by what's in them.
   * Paid plans with Smart Search on; otherwise 402 (not in the plan) or 409
   * (switched off for this workspace). The server returns media only to a TV.
   */
  async contentSearch(workspaceId: string, q: string): Promise<FileItem[]> {
    const r = await this.http.request<{ ok: true; files?: FileItem[] }>("/api/search/content", { query: { workspace_id: workspaceId, q } });
    return r.files ?? [];
  }

  async file(id: string): Promise<FileDetail> {
    const r = await this.http.request<{ ok: true; file: FileDetail }>(`/api/files/${encodeURIComponent(id)}`);
    return r.file;
  }

  /**
   * Thumbnail URL; send it with the bearer header (ui/components/Thumb).
   * For a video this is the poster frame - there is no GET poster route.
   */
  thumbUrl(id: string, w: ThumbWidth, version?: number): string {
    return this.http.url(`/api/files/${encodeURIComponent(id)}/thumb`, { w, version });
  }

  /**
   * Resolves a URL the server handed us (continue-watching `poster_url`, today
   * always a relative `/api/files/:id/thumb?w=512&version=N`) for a request
   * that will carry the bearer header. A relative path resolves against the
   * API; an absolute URL is accepted only on the API's own origin (same scheme,
   * host and port). Anything else - another host, http://, //host, data:,
   * javascript: - returns null, so the caller builds its own URL and the token
   * never goes to a host that is not dosya's API. (Strix finding, CWE-201.)
   * Plain string checks, not `URL`: React Native's URL lacks `origin`.
   */
  apiUrl(pathOrUrl: string): string | null {
    const isAbsolute = /^[a-z][a-z0-9+.-]*:/i.test(pathOrUrl) || pathOrUrl.startsWith("//");
    if (!isAbsolute) return this.http.url(pathOrUrl);
    const origin = /^(https?:\/\/[^/?#]+)/i.exec(this.http.baseUrl)?.[1]?.toLowerCase();
    if (!origin) return null;
    const lower = pathOrUrl.toLowerCase();
    return lower === origin || lower.startsWith(`${origin}/`) || lower.startsWith(`${origin}?`) ? pathOrUrl : null;
  }

  /** A workspace's icon image; send it with the bearer header. */
  workspaceIconUrl(workspaceId: string): string {
    return this.http.url(`/api/workspaces/${encodeURIComponent(workspaceId)}/icon`);
  }

  /** Playback URL (Range, bearer header). Never download-url: plan §6. */
  rawUrl(id: string): string {
    return this.http.url(`/api/files/${encodeURIComponent(id)}/raw`);
  }

  // ── Resume (contract §3) ──────────────────────────────────────────────
  getPosition(fileId: string): Promise<PositionRecord | null> {
    return orNull(this.http.request<PositionRecord>(`/api/files/${encodeURIComponent(fileId)}/position`));
  }

  /** Null when the route is not deployed yet; playback still works without resume. */
  startPlayback(fileId: string): Promise<PositionRecord | null> {
    return orNull(this.http.request<PositionRecord>(`/api/files/${encodeURIComponent(fileId)}/position/start`, { method: "POST", json: {} }));
  }

  /**
   * Returns the new revision, or { conflict } on 409. 404 (route missing or
   * record gone) is reported as conflict-free "gone" so the caller stops saving.
   */
  async savePosition(
    fileId: string,
    body: { playback_id: string; revision: number; position_s: number; duration_s: number },
  ): Promise<{ revision: number } | { conflict: PositionRecord | null } | { gone: true }> {
    try {
      const r = await this.http.request<{ revision: number }>(`/api/files/${encodeURIComponent(fileId)}/position`, { method: "PUT", json: body });
      return { revision: r.revision };
    } catch (e) {
      if (isApiError(e) && e.kind === "conflict") {
        const current = (e.body as { current?: PositionRecord } | undefined)?.current ?? null;
        return { conflict: current };
      }
      if (isApiError(e) && e.kind === "not_found") return { gone: true };
      throw e;
    }
  }

  async continueWatching(limit = 20): Promise<ContinueWatchingItem[]> {
    const r = await orNull(this.http.request<{ items: ContinueWatchingItem[] }>("/api/me/continue-watching", { query: { limit } }));
    return r?.items ?? [];
  }
}

export { ApiError };
