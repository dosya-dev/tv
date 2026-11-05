export const DEFAULT_API_BASE_URL = "https://api.dosya.dev";
export const DELETE_ACCOUNT_URL = "https://app.dosya.dev/delete-account";

/** Accepts an override (env / app config extra) and falls back to production. */
export function resolveApiBaseUrl(override: unknown): string {
  if (typeof override === "string" && /^https?:\/\/[^\s]+$/.test(override.trim())) return override.trim().replace(/\/+$/, "");
  return DEFAULT_API_BASE_URL;
}
