import { ServerEndpoint } from "../network/serverEndpoint";
import { applyProfileScope } from "./profileScope";

export type RestAuthentication =
  | { mode: "token"; accessToken: string }
  | { mode: "cookie" };

const RESERVED_HEADERS = new Set([
  "authorization", "proxy-authorization", "cookie", "host", "connection",
  "content-length", "transfer-encoding", "upgrade", "te", "trailer"
]);
const HEADER_NAME = /^[!#$%&\x27*+.^_`|~0-9A-Za-z-]+$/;

function validateCustomHeaders(headers: Readonly<Record<string, string>>): void {
  const seen = new Set<string>();
  for (const [rawName, value] of Object.entries(headers)) {
    const name = rawName.trim();
    const normalized = name.toLowerCase();
    if (!HEADER_NAME.test(name)) throw new TypeError("Invalid custom header name");
    if (RESERVED_HEADERS.has(normalized) || normalized.startsWith("sec-websocket-")) {
      throw new TypeError("Header is managed by the app");
    }
    if (seen.has(normalized)) throw new TypeError("Duplicate custom header name");
    if (!/^[\x09\x20-\x7e]*$/.test(value)) throw new TypeError("Invalid custom header value");
    seen.add(normalized);
  }
}

export interface HermesHttpClientOptions {
  endpoint: ServerEndpoint;
  authentication: RestAuthentication;
  customHeaders?: Readonly<Record<string, string>>;
  profile?: string | null;
  fetcher?: typeof fetch;
}

export class HermesApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly statusText: string,
    readonly responseBody: unknown
  ) {
    super(message);
    this.name = "HermesApiError";
  }
}

/**
 * REST transport with the two auth modes observed in upstream ApiClient:
 * bearer header in token mode; cookie-only in dashboard-gated mode.
 * This deliberately has no automatic retry policy because replaying a POST
 * can duplicate server-side work.
 */
export class HermesHttpClient {
  private readonly fetcher: typeof fetch;

  constructor(private readonly options: HermesHttpClientOptions) {
    validateCustomHeaders(options.customHeaders ?? {});
    this.fetcher = options.fetcher ?? fetch;
  }

  async requestRaw(path: string, init: RequestInit = {}): Promise<Response> {
    const url = applyProfileScope(
      this.options.endpoint.resolve(path),
      this.options.endpoint,
      this.options.profile
    );
    const headers = new Headers(init.headers);
    if (!headers.has("Accept")) headers.set("Accept", "*/*");

    if (this.options.authentication.mode === "token") {
      const token = this.options.authentication.accessToken;
      if (!token) throw new TypeError("Bearer token is required in token authentication mode");
      headers.set("Authorization", `Bearer ${token}`);
    } else {
      headers.delete("Authorization");
    }

    for (const [name, value] of Object.entries(this.options.customHeaders ?? {})) {
      headers.set(name, value);
    }

    const response = await this.fetcher(url.toString(), {
      ...init,
      headers,
      credentials: "include"
    });
    if (!response.ok) {
      const contentType = response.headers.get("content-type") ?? "";
      const rawBody = await response.text().catch(() => "");
      let body: unknown = rawBody;
      if (contentType.includes("application/json")) { try { body = JSON.parse(rawBody); } catch { body = undefined; } }
      throw new HermesApiError(
        `Hermes dashboard request failed with HTTP ${response.status}`,
        response.status,
        response.statusText,
        body
      );
    }
    return response;
  }

  async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    headers.set("Accept", "application/json");
    const response = await this.requestRaw(path, { ...init, headers });
    if (response.status === 204) return undefined as T;

    const contentType = response.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      return await response.json().catch(() => undefined) as T;
    }
    return await response.text().catch(() => "") as T;
  }
}
