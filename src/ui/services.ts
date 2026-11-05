import Constants from "expo-constants";
import * as Device from "expo-device";
import { Image } from "expo-image";
import * as SecureStore from "expo-secure-store";
import { clearVideoCacheAsync } from "expo-video";
import { Platform } from "react-native";
import {
  DosyaTvApi,
  HttpClient,
  resolveApiBaseUrl,
  SessionManager,
  type SessionStore,
  type StoredSession,
  type TvClientId,
  type TvPlatform,
} from "@/core";

/**
 * Tokens live in the platform secure store: the Keychain on tvOS and the
 * Android Keystore-backed store on Android TV (expo-secure-store supports
 * both; its podspec declares tvOS 16.4+).
 */
const SESSION_KEY = "dosya.tv.session";
/** Cached account state (last workspace, slideshow prefs). Wiped on sign-out. */
const STATE_KEY = "dosya.tv.state";

const secureStore: SessionStore = {
  async load() {
    const raw = await SecureStore.getItemAsync(SESSION_KEY);
    if (!raw) return null;
    try {
      const s = JSON.parse(raw) as StoredSession;
      return s && typeof s.accessToken === "string" && typeof s.refreshToken === "string" ? s : null;
    } catch {
      return null;
    }
  },
  async save(s) {
    await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(s));
  },
  async clear() {
    await SecureStore.deleteItemAsync(SESSION_KEY);
  },
};

export const platform: TvPlatform =
  Platform.OS === "ios" ? "tvos" : (Device.manufacturer ?? "").toLowerCase() === "amazon" ? "firetv" : "androidtv";

const CLIENT_IDS: Record<TvPlatform, TvClientId> = { tvos: "dosya-tvos", androidtv: "dosya-androidtv", firetv: "dosya-firetv" };

export const platformName = platform === "tvos" ? "Apple TV" : platform === "firetv" ? "Fire TV" : "Android TV";
export const deviceModel = (Device.modelName ?? platformName).slice(0, 64);

export const apiBaseUrl = resolveApiBaseUrl(
  (Constants.expoConfig?.extra as { apiBaseUrl?: string } | undefined)?.apiBaseUrl,
);

export const http = new HttpClient({
  baseUrl: apiBaseUrl,
  headers: { "X-Dosya-Client": `${CLIENT_IDS[platform]}/${Constants.expoConfig?.version ?? "0"}` },
});
export const api = new DosyaTvApi(http, CLIENT_IDS[platform]);
export const session = new SessionManager({ store: secureStore, refresh: (rt) => api.refreshToken(rt) });
http.attachSession(session);

/** Bearer header for images/video. Empty when signed out. */
export function authHeaders(): Record<string, string> {
  const s = session.current();
  return s ? { Authorization: `Bearer ${s.accessToken}` } : {};
}

export interface CachedState {
  workspaceId?: string;
  slideshowSeconds?: 3 | 5 | 10 | 20;
  slideshowShuffle?: boolean;
  slideshowVideos?: boolean;
}

export async function loadState(): Promise<CachedState> {
  try {
    const raw = await SecureStore.getItemAsync(STATE_KEY);
    return raw ? (JSON.parse(raw) as CachedState) : {};
  } catch {
    return {};
  }
}

export async function saveState(patch: Partial<CachedState>): Promise<CachedState> {
  const next = { ...(await loadState()), ...patch };
  try {
    await SecureStore.setItemAsync(STATE_KEY, JSON.stringify(next));
  } catch {
    // Prefs are a convenience; never block on them.
  }
  return next;
}

/** Everything private on the device: images, video cache, cached state. */
export async function wipeLocalData(): Promise<void> {
  await Promise.allSettled([
    Image.clearDiskCache(),
    Image.clearMemoryCache(),
    clearVideoCacheAsync(),
    SecureStore.deleteItemAsync(STATE_KEY),
  ]);
}

/** Sign-out from Settings: revoke on the server (best effort), then wipe. */
export async function signOut(): Promise<void> {
  const s = session.current();
  await api.logout(s?.accessToken ?? null, s?.refreshToken ?? null);
  await wipeLocalData();
  await session.clearLocal("user");
}
