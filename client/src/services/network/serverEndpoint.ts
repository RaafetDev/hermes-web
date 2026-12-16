export type CleartextPolicy = "deny" | "allow-with-warning";

declare global {
  interface Window {
    __HERMES_WEB_CONFIG__?: {
      proxyEnabled?: boolean;
      proxyManagedAuth?: boolean;
      defaultBaseUrl?: string | null;
    };
  }
}

const runtimeDefaultBaseUrl = typeof window !== "undefined"
  ? window.__HERMES_WEB_CONFIG__?.defaultBaseUrl?.trim()
  : undefined;
export const DEFAULT_BASE_URL = runtimeDefaultBaseUrl || "https://127.0.0.1:9119/";
export const CLEARTEXT_WARNING =
  "Cleartext HTTP exposes credentials and messages. Use HTTPS unless this is a trusted development network.";

export class ServerEndpoint {
  readonly baseUrl: URL;
  readonly securityWarning: string | null;

  private constructor(baseUrl: URL, securityWarning: string | null) {
    this.baseUrl = baseUrl;
    this.securityWarning = securityWarning;
  }

  get isOffDeviceHttp(): boolean {
    const host = this.baseUrl.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    return this.baseUrl.protocol !== "https:" && host !== "127.0.0.1" && host !== "::1";
  }

  static parse(rawValue: string, cleartextPolicy: CleartextPolicy = "deny"): ServerEndpoint {
    const raw = rawValue.trim();
    if (!raw) throw new TypeError("Base URL is required");
    if (!/^https?:\/\//i.test(raw)) throw new TypeError("Base URL must use https:// or http://");

    let parsed: URL;
    try {
      parsed = new URL(raw);
    } catch {
      throw new TypeError("Malformed base URL");
    }

    if (parsed.username || parsed.password) throw new TypeError("Base URL must not contain credentials");
    if (parsed.search) throw new TypeError("Base URL must not contain a query");
    if (parsed.hash) throw new TypeError("Base URL must not contain a fragment");

    if (!parsed.pathname.endsWith("/")) parsed.pathname += "/";
    if (parsed.protocol !== "https:" && cleartextPolicy !== "allow-with-warning") {
      throw new TypeError("Use HTTPS for dashboard connections.");
    }

    return new ServerEndpoint(
      parsed,
      parsed.protocol === "https:" ? null : CLEARTEXT_WARNING
    );
  }

  static parseForBuild(rawValue: string): ServerEndpoint {
    return ServerEndpoint.parse(rawValue, "allow-with-warning");
  }

  static fromLegacy(host: string, port: number): ServerEndpoint {
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new RangeError("Legacy port is out of range");
    }
    const normalizedHost = host.trim().replace(/^\[|\]$/g, "");
    if (!normalizedHost) throw new TypeError("Legacy host is required");
    const url = new URL("http://127.0.0.1/");
    url.hostname = normalizedHost.includes(":") ? `[${normalizedHost}]` : normalizedHost;
    url.port = String(port);
    return ServerEndpoint.parse(url.toString(), "allow-with-warning");
  }

  resolve(relativePath: string): URL {
    const path = relativePath.trim().replace(/^\/+/, "");
    if (!path) throw new TypeError("Endpoint path must not be blank");
    if (path.split("/").some((segment) => segment === "..")) {
      throw new TypeError("Endpoint path must not escape the configured base path");
    }
    const resolved = new URL(path, this.baseUrl);
    if (resolved.origin !== this.baseUrl.origin || !resolved.pathname.startsWith(this.baseUrl.pathname)) {
      throw new TypeError("Endpoint path must remain within the configured server path");
    }
    return resolved;
  }

  webSocketUrl(authParameter: "token" | "ticket", credential: string): string {
    return this.webSocketUrlForPath("api/ws", authParameter, credential);
  }

  webSocketUrlForPath(
    path: string,
    authParameter: "token" | "ticket",
    credential: string,
    extraParams: Record<string, string> = {}
  ): string {
    if (authParameter !== "token" && authParameter !== "ticket") {
      throw new TypeError("Unsupported WebSocket authentication parameter");
    }
    const url = this.resolve(path);
    url.searchParams.set(authParameter, credential);
    for (const [key, value] of Object.entries(extraParams)) url.searchParams.set(key, value);
    url.protocol = this.baseUrl.protocol === "https:" ? "wss:" : "ws:";
    return url.toString();
  }

  static redactWebSocketUrlForLog(rawUrl: string): string {
    if (!/^wss?:\/\//i.test(rawUrl)) return "<invalid-websocket-url>";
    try {
      const url = new URL(rawUrl);
      url.search = "";
      url.hash = "";
      return url.toString();
    } catch {
      return "<invalid-websocket-url>";
    }
  }
}
