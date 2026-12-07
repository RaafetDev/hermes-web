import { describe, expect, it } from "vitest";
import { ServerEndpoint } from "../network/serverEndpoint";
import { applyProfileScope, isProfileScopedRestPath } from "./profileScope";

const endpoint = ServerEndpoint.parse("https://dashboard.test/hermes/proxy/");

describe("ProfileScopeInterceptor parity", () => {
  it("matches scoped prefixes on whole path segments only", () => {
    expect(isProfileScopedRestPath("/api/cron/jobs")).toBe(true);
    expect(isProfileScopedRestPath("/api/webhooks")).toBe(true);
    expect(isProfileScopedRestPath("/api/status/health")).toBe(true);
    expect(isProfileScopedRestPath("/api/statusXYZ")).toBe(false);
    expect(isProfileScopedRestPath("/api/gatewayExtra")).toBe(false);
    expect(isProfileScopedRestPath("/api/ops/global-restart")).toBe(false);
    expect(isProfileScopedRestPath("/api/ops/backup/create")).toBe(true);
    expect(isProfileScopedRestPath("/api/dashboard/plugins/sample/visibility")).toBe(true);
  });

  it("injects the active profile through reverse-proxy base paths", () => {
    const url = endpoint.resolve("api/cron/jobs");
    const scoped = applyProfileScope(url, endpoint, "work profile");
    expect(scoped.pathname).toBe("/hermes/proxy/api/cron/jobs");
    expect(scoped.searchParams.get("profile")).toBe("work profile");
  });

  it("preserves an explicit profile query and leaves global endpoints unchanged", () => {
    const explicit = endpoint.resolve("api/cron/jobs?profile=archive");
    expect(applyProfileScope(explicit, endpoint, "work").searchParams.get("profile")).toBe("archive");
    const global = endpoint.resolve("api/auth/providers");
    expect(applyProfileScope(global, endpoint, "work").searchParams.has("profile")).toBe(false);
  });
});
