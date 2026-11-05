import * as SecureStore from "expo-secure-store";
import { reloadAppAsync } from "expo";
import { I18nManager } from "react-native";
import { deviceLanguageTags, matchDeviceLocale } from "./device-locale";
import { isLocale, localeDir, LOCALES, type Locale } from "./locales";
import { setLocale } from "./t";

export { LOCALE_LABELS, LOCALES, type Locale } from "./locales";
export type { MessageKey } from "./keys";
export { currentLocale, intlLocale, isRtl, t, tAround } from "./t";

/**
 * The TV's translator. One language per JS runtime: changing it remounts the
 * app (the root is keyed by locale), and changing direction (to or from
 * Arabic, Hebrew, Persian) restarts it, because React Native fixes the layout
 * direction at start.
 */

/** The viewer's own choice. Survives sign-out: it belongs to the TV, not the account. */
const CHOICE_KEY = "dosya.tv.locale";
/** "<ms>:<1|0>" of the last direction restart, so a failed switch can't loop. */
const RELOAD_KEY = "dosya.tv.directionReloadAt";
const RELOAD_GUARD_MS = 60_000;

/** Saved choice, else the TV's system language, else English. */
export async function resolveLocale(): Promise<Locale> {
  try {
    const saved = await SecureStore.getItemAsync(CHOICE_KEY);
    if (isLocale(saved)) return saved;
  } catch {
    // No keychain (unsigned simulator): fall back to the TV's language.
  }
  return matchDeviceLocale(deviceLanguageTags(), LOCALES);
}

/**
 * Applies a language at start. Returns false when the app is restarting to
 * change layout direction (render nothing meanwhile).
 */
export async function startLocale(l: Locale): Promise<boolean> {
  setLocale(l);
  const rtl = localeDir(l) === "rtl";
  try {
    I18nManager.allowRTL(rtl);
    I18nManager.forceRTL(rtl);
    I18nManager.swapLeftAndRightInRTL(false);
  } catch {
    return true;
  }
  if (I18nManager.isRTL === rtl) return true;
  // The direction only changes at the next start: restart once, unless we
  // just did (a platform that ignores forceRTL would loop).
  try {
    const last = await SecureStore.getItemAsync(RELOAD_KEY).catch(() => null);
    const [at, dir] = (last ?? "").split(":");
    if (Date.now() - Number(at) < RELOAD_GUARD_MS && dir === (rtl ? "1" : "0")) return true;
    await SecureStore.setItemAsync(RELOAD_KEY, `${Date.now()}:${rtl ? "1" : "0"}`).catch(() => undefined);
    await reloadAppAsync("layout direction");
    return false;
  } catch {
    return true;
  }
}

/** The viewer picked a language in Settings. null = follow the TV again. */
export async function chooseLocale(l: Locale | null): Promise<Locale> {
  try {
    if (l) await SecureStore.setItemAsync(CHOICE_KEY, l);
    else await SecureStore.deleteItemAsync(CHOICE_KEY);
  } catch {
    // Not saved (no keychain): applies until the app restarts.
  }
  return l ?? matchDeviceLocale(deviceLanguageTags(), LOCALES);
}

/** Whether the TV itself is set to a language we ship (for the "System" label). */
export function systemLocale(): Locale {
  return matchDeviceLocale(deviceLanguageTags(), LOCALES);
}

/** Has a saved choice (vs following the TV). */
export async function hasChoice(): Promise<boolean> {
  try {
    return isLocale(await SecureStore.getItemAsync(CHOICE_KEY));
  } catch {
    return false;
  }
}

