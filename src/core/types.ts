/**
 * Wire shapes the TV app reads. Plain TypeScript, no React Native imports:
 * this folder moves to packages/tv-core when the Tizen/webOS app starts.
 *
 * Sources: docs/TV-API-CONTRACT.md (tv/*, position, continue-watching) and
 * the existing apps/api routes (me, workspaces, files, library, favourites,
 * thumb, raw).
 */

export type TvClientId = "dosya-tvos" | "dosya-androidtv" | "dosya-firetv";

export interface DeviceAuthStart {
  device_code: string;
  user_code: string;
  verification_uri: string;
  verification_uri_complete: string;
  expires_in: number;
  interval: number;
}

export interface TvUser {
  id: string;
  name: string;
  email: string;
  avatar_url: string | null;
}

/** RFC 6749 §5.1 token response, plus the dosya `user` member. */
export interface TokenResponse {
  access_token: string;
  token_type: "Bearer" | string;
  expires_in: number;
  refresh_token: string;
  scope?: string;
  user?: TvUser;
}

/** What we keep in the secure store. */
export interface StoredSession {
  accessToken: string;
  refreshToken: string;
  /** Unix ms when the access token expires. */
  expiresAt: number;
  user: TvUser | null;
}

export interface Me {
  id: string;
  name: string;
  email: string;
  initials?: string;
  avatar_url: string | null;
  plan?: { id: string; name: string };
}

export interface Workspace {
  id: string;
  name: string;
  slug?: string;
  owner_id: string;
  icon_initials: string | null;
  icon_color: string | null;
  /** Set when the workspace has an uploaded logo (GET /api/workspaces/:id/icon). */
  icon_image_url?: string | null;
  role_id?: string;
  /** Not on the wire today; the TV derives "mine" from owner_id === me.id. */
  owner_name?: string | null;
}

export interface FileItem {
  id: string;
  name: string;
  size_bytes: number;
  mime_type: string;
  extension: string | null;
  created_at: number;
  updated_at?: number;
  current_version?: number;
  lock_mode?: string;
  live_video_id?: string | null;
  live_photo_id?: string | null;
}

export interface FileDetail extends FileItem {
  folder_id?: string | null;
  workspace_id?: string;
  uploader_name?: string | null;
}

export interface FolderItem {
  id: string;
  name: string;
  created_at: number;
  file_count: number;
  lock_mode?: string;
}

export interface FileListPage {
  folders: FolderItem[];
  files: FileItem[];
  breadcrumbs: { id: string; name: string }[];
  pagination: { page: number; per_page: number; total_files: number; total_pages: number };
}

export interface LibraryItem extends FileItem {
  folder_id: string | null;
  taken_at: number;
}

export interface LibraryPage {
  months: { key: string; label: string; files: LibraryItem[] }[];
  next_cursor: string | null;
  total?: number;
}

export type LibraryKind = "photos" | "videos";

/** Contract §3. */
export interface PositionRecord {
  playback_id?: string;
  revision: number;
  position_s: number;
  duration_s: number;
  state?: "in_progress" | "completed";
  updated_at?: number;
  /** Optional: which TV saved it, for "Stopped at 12:40 on Living room". Not in the contract yet. */
  device_name?: string | null;
}

export interface ContinueWatchingItem {
  file_id: string;
  name: string;
  folder_path: string | null;
  position_s: number;
  duration_s: number;
  updated_at: number;
  poster_url: string | null;
}
