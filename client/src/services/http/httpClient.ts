import { ServerEndpoint } from "../network/serverEndpoint";

export type RestAuthentication =
  | { mode: "token"; accessToken: string }
  | { mode: "cookie" };

export interface HermesHttpClientOptions {
  endpoint: ServerEndpoint;
  authentication: RestAuthentication;
  customHeaders?: Readonly<Record<string, string>>;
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
    this.fetcher = options.fetcher ?? fetch;
  }

  async request<T>(
    path: string,
    init: RequestInit = {}
  ): Promise<T> {
    const url = this.options.endpoint.resolve(path);
    const headers = new Headers(init.headers);
    headers.set("Accept", "application/json");

    if (this.options.authentication.mode === "token") {
      const token = this.options.authentication.accessToken;
      if (!token) throw new TypeError("Bearer token is required in token authentication mode");
      headers.set("Authorization", `Bearer ${token}`);
    } else {
      // Upstream explicitly avoids Authorization in cookie-gated mode.
      headers.delete("Authorization");
    }

    for (const [name, value] of Object.entries(this.options.customHeaders ?? {})) {
      headers.set(name, value);
    }

    const response = await this.fetcher(url, {
      ...init,
      headers,
      credentials: "include"
    });

    if (response.status === 204) return undefined as T;

    const contentType = response.headers.get("content-type") ?? "";
    let body: unknown;
    if (contentType.includes("application/json")) {
      body = await response.json().catch(() => undefined);
    } else {
      body = await response.text().catch(() => "");
    }

    if (!response.ok) {
      throw new HermesApiError(
        `Hermes dashboard request failed with HTTP ${response.status}`,
        response.status,
        response.statusText,
        body
      );
    }

    return body as T;
  }
}
