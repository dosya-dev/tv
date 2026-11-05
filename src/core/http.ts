import { ApiError, isApiError, kindForStatus } from "./errors";
import type { SessionManager } from "./session";

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE" | "HEAD";
  query?: Record<string, string | number | boolean | null | undefined>;
  /** JSON body. */
  json?: unknown;
  /** application/x-www-form-urlencoded body (RFC 8628 endpoints). */
  form?: Record<string, string | undefined>;
  /** Send the bearer token (default true). */
  auth?: boolean;
  /** With auth: false, send exactly this bearer (no refresh on 401). */
  bearer?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface HttpClientOptions {
  baseUrl: string;
  fetch?: FetchLike;
  timeoutMs?: number;
  /** Sent on every request, e.g. a user agent the server can log. */
  headers?: Record<string, string>;
}

export function buildUrl(baseUrl: string, path: string, query?: RequestOptions["query"]): string {
  const base = baseUrl.replace(/\/+$/, "");
  let url = `${base}${path.startsWith("/") ? path : `/${path}`}`;
  if (query) {
    const parts: string[] = [];
    for (const [k, v] of Object.entries(query)) {
      if (v === undefined || v === null) continue;
      parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
    }
    if (parts.length) url += (url.includes("?") ? "&" : "?") + parts.join("&");
  }
  return url;
}

function encodeForm(form: Record<string, string | undefined>): string {
  return Object.entries(form)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v as string)}`)
    .join("&");
}

/**
 * Thin fetch wrapper. On a 401 with auth it refreshes once (single flight in
 * SessionManager) and retries; a second 401 means the session was revoked.
 */
export class HttpClient {
  private session: SessionManager | null = null;
  private readonly fetchImpl: FetchLike;

  constructor(private readonly opts: HttpClientOptions) {
    this.fetchImpl = opts.fetch ?? ((input, init) => fetch(input, init));
  }

  get baseUrl(): string {
    return this.opts.baseUrl.replace(/\/+$/, "");
  }

  attachSession(session: SessionManager) {
    this.session = session;
  }

  url(path: string, query?: RequestOptions["query"]): string {
    return buildUrl(this.opts.baseUrl, path, query);
  }

  async request<T>(path: string, o: RequestOptions = {}): Promise<T> {
    const auth = o.auth !== false;
    if (!auth || !this.session) return this.send<T>(path, o, o.bearer ?? null);

    const token = await this.session.accessToken();
    try {
      return await this.send<T>(path, o, token);
    } catch (e) {
      if (!isApiError(e) || e.kind !== "unauthorized") throw e;
    }
    // 401: maybe expired early (clock skew) - refresh once and retry.
    const fresh = await this.session.refresh();
    try {
      return await this.send<T>(path, o, fresh.accessToken);
    } catch (e) {
      if (isApiError(e) && e.kind === "unauthorized") {
        await this.session.clearLocal("revoked");
        throw new ApiError("signed_out", { status: 401, message: "Session revoked" });
      }
      throw e;
    }
  }

  private async send<T>(path: string, o: RequestOptions, token: string | null): Promise<T> {
    const headers: Record<string, string> = { Accept: "application/json", ...(this.opts.headers ?? {}) };
    let body: string | undefined;
    if (o.form) {
      headers["Content-Type"] = "application/x-www-form-urlencoded";
      body = encodeForm(o.form);
    } else if (o.json !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(o.json);
    }
    if (token) headers.Authorization = `Bearer ${token}`;

    const controller = new AbortController();
    const timeoutMs = o.timeoutMs ?? this.opts.timeoutMs ?? 20_000;
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const onOuterAbort = () => controller.abort();
    o.signal?.addEventListener("abort", onOuterAbort);

    let res: Response;
    try {
      res = await this.fetchImpl(this.url(path, o.query), { method: o.method ?? "GET", headers, body, signal: controller.signal });
    } catch (e) {
      throw new ApiError("network", { message: e instanceof Error ? e.message : String(e) });
    } finally {
      clearTimeout(timer);
      o.signal?.removeEventListener("abort", onOuterAbort);
    }

    const text = await res.text().catch(() => "");
    let data: unknown = undefined;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }
    if (res.ok) return data as T;

    // RFC 6749 §5.2 error body from the token endpoint. The TV endpoints also
    // answer 429 {error:"slow_down"} and 503 {error:"temporarily_unavailable"}
    // with Retry-After; those keep their HTTP kind (retryable) plus the code.
    const oauthCode = typeof data === "object" && data !== null && typeof (data as { error?: unknown }).error === "string" && path.startsWith("/api/auth/tv/")
      ? (data as { error: string }).error
      : null;
    const raHeader = res.headers?.get?.("retry-after");
    const ra = raHeader ? Number(raHeader) : NaN;
    const retryAfterMs = Number.isFinite(ra) && ra >= 0 ? ra * 1000 : null;
    if (oauthCode && res.status === 400) throw new ApiError("oauth", { status: 400, code: oauthCode, body: data, retryAfterMs });
    throw new ApiError(kindForStatus(res.status), { status: res.status, body: data, code: oauthCode, retryAfterMs });
  }
}
