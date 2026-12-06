import { describe, expect, it } from "vitest";
import { CLEARTEXT_WARNING, DEFAULT_BASE_URL, ServerEndpoint } from "./serverEndpoint";

describe("ServerEndpoint", () => {
  it("uses the upstream default endpoint", () => {
    expect(DEFAULT_BASE_URL).toBe("https://127.0.0.1:9119/");
  });

  it("normalizes a base URL and preserves reverse-proxy path prefixes", () => {
    const endpoint = ServerEndpoint.parse("https://example.test/hermes");
    expect(endpoint.baseUrl.toString()).toBe("https://example.test/hermes/");
    expect(endpoint.resolve("api/status").toString()).toBe("https://example.test/hermes/api/status");
  });

  it("rejects credentials, query strings and fragments in the base URL", () => {
    expect(() => ServerEndpoint.parse("https://user:pass@example.test/")).toThrow("must not contain credentials");
    expect(() => ServerEndpoint.parse("https://example.test/?token=x")).toThrow("must not contain a query");
    expect(() => ServerEndpoint.parse("https://example.test/#x")).toThrow("must not contain a fragment");
  });

  it("rejects cleartext by default and warns when explicitly allowed", () => {
    expect(() => ServerEndpoint.parse("http://example.test/")).toThrow("Use HTTPS");
    const endpoint = ServerEndpoint.parseForBuild("http://example.test/");
    expect(endpoint.securityWarning).toBe(CLEARTEXT_WARNING);
    expect(endpoint.isOffDeviceHttp).toBe(true);
  });

  it("allows loopback HTTP without classifying it as off-device", () => {
    expect(ServerEndpoint.parseForBuild("http://127.0.0.1:9119/").isOffDeviceHttp).toBe(false);
  });

  it("rejects traversal outside the configured base path", () => {
    const endpoint = ServerEndpoint.parse("https://example.test/proxy/");
    expect(() => endpoint.resolve("../admin")).toThrow("must not escape");
  });

  it("builds the upstream WebSocket path and auth query", () => {
    const endpoint = ServerEndpoint.parse("https://example.test/prefix/");
    const url = new URL(endpoint.webSocketUrl("ticket", "secret-ticket"));
    expect(url.protocol).toBe("wss:");
    expect(url.pathname).toBe("/prefix/api/ws");
    expect(url.searchParams.get("ticket")).toBe("secret-ticket");
  });

  it("redacts all WebSocket query credentials from diagnostics", () => {
    expect(ServerEndpoint.redactWebSocketUrlForLog("wss://example.test/api/ws?ticket=secret"))
      .toBe("wss://example.test/api/ws");
  });
});
