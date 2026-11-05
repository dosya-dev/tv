import { t } from "../i18n/t";

/**
 * One error type for every API failure, and the user messages from
 * TV-APP-PLAN.md §6. Screens never show raw server text.
 */

export type ApiErrorKind =
  | "network" // fetch threw, timed out, or no response
  | "unauthorized" // 401 that a refresh could not fix
  | "signed_out" // refresh token rejected (invalid_grant) or session revoked
  | "forbidden" // 403 (outside the tv scope, or no access)
  | "not_found" // 404 (gone, never existed, or Vault/locked hidden as absent)
  | "conflict" // 409
  | "unsupported" // 415 (e.g. no thumbnail for this file)
  | "rate_limited" // 429
  | "oauth" // RFC 6749 error JSON from the token endpoint
  | "server"; // 5xx or anything else unexpected

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  readonly status: number | null;
  /** RFC 6749 `error` code when kind === "oauth". */
  readonly code: string | null;
  readonly body: unknown;
  /** From a Retry-After header (seconds form), when the server sent one. */
  readonly retryAfterMs: number | null;

  constructor(kind: ApiErrorKind, opts: { status?: number | null; code?: string | null; body?: unknown; message?: string; retryAfterMs?: number | null } = {}) {
    super(opts.message ?? `${kind}${opts.code ? `:${opts.code}` : ""}${opts.status ? ` (${opts.status})` : ""}`);
    this.name = "ApiError";
    this.kind = kind;
    this.status = opts.status ?? null;
    this.code = opts.code ?? null;
    this.body = opts.body;
    this.retryAfterMs = opts.retryAfterMs ?? null;
  }
}

export function isApiError(e: unknown): e is ApiError {
  return e instanceof ApiError;
}

export function kindForStatus(status: number): ApiErrorKind {
  if (status === 401) return "unauthorized";
  if (status === 403) return "forbidden";
  if (status === 404 || status === 410) return "not_found";
  if (status === 409) return "conflict";
  if (status === 415) return "unsupported";
  if (status === 429) return "rate_limited";
  return "server";
}

/** The sentences a viewer sees, in the TV's language (read at call time). */
export const MESSAGES = {
  get formatUnsupported() {
    return t("errors.formatUnsupported");
  },
  get formatUnsupportedHint() {
    return t("errors.formatUnsupportedHint");
  },
  get signedOut() {
    return t("errors.signedOut");
  },
  get reconnecting() {
    return t("errors.reconnecting");
  },
  get checkConnection() {
    return t("errors.checkConnection");
  },
  get rateLimited() {
    return t("errors.rateLimited");
  },
  get gone() {
    return t("errors.gone");
  },
  get photoUnavailable() {
    return t("errors.photoUnavailable");
  },
  get generic() {
    return t("errors.generic");
  },
};

/** Map any failure to the sentence a viewer sees. */
export function userMessage(e: unknown, context: "video" | "photo" | "general" = "general"): string {
  if (!isApiError(e)) return context === "video" ? MESSAGES.checkConnection : MESSAGES.generic;
  switch (e.kind) {
    case "network":
      return MESSAGES.checkConnection;
    case "signed_out":
    case "unauthorized":
      return MESSAGES.signedOut;
    case "rate_limited":
      return MESSAGES.rateLimited;
    case "not_found":
    case "forbidden":
      return context === "photo" ? MESSAGES.photoUnavailable : context === "video" ? MESSAGES.gone : t("errors.notAvailable");
    case "unsupported":
      return context === "video" ? MESSAGES.formatUnsupported : MESSAGES.photoUnavailable;
    default:
      return MESSAGES.generic;
  }
}
