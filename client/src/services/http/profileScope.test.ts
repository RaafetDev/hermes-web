import { describe, expect, it } from "vitest";
import { ServerEndpoint } from "../network/serverEndpoint";
import { applyProfileScope, isProfileScopedRestPath } from "./profileScope";
import { decorateGatewayProfileParams } from "@hermes-web/shared/gateway/profileScope";
import {
  profileBotMeta, profileEffectiveDescription, profileEffectiveTitle, profileIsHidden, validateProfileName
} from "@hermes-web/shared/types";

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


describe("WebSocket profile parameter allowlist", () => {
  it("decorates only upstream-scoped RPC methods and preserves explicit scope", () => {
    expect(decorateGatewayProfileParams("session.list", {}, "work")).toEqual({ profile: "work" });
    expect(decorateGatewayProfileParams("projects.list", {}, "work")).toEqual({ profile: "work" });
    expect(decorateGatewayProfileParams("gateway.ping", {}, "work")).toEqual({});
    const explicit = { profile: "archive", limit: 10 };
    expect(decorateGatewayProfileParams("session.list", explicit, "work")).toBe(explicit);
  });
});

describe("profile metadata and name validation", () => {
  const profile = {
    name: "work",
    display_name: "Work display",
    description: "Server description",
    ui_meta: { "hermes-bots": { title: "Work bot", description: "Bot description", hidden: true } }
  };
  it("uses Hermes bot metadata before profile display fields", () => {
    expect(profileBotMeta(profile)).toMatchObject({ title: "Work bot", hidden: true });
    expect(profileEffectiveTitle(profile)).toBe("Work bot");
    expect(profileEffectiveDescription(profile)).toBe("Bot description");
    expect(profileIsHidden(profile)).toBe(true);
  });
  it("falls back to profile fields and rejects malformed metadata", () => {
    expect(profileEffectiveTitle({ name: "personal", display_name: "Personal", description: "Private" })).toBe("Personal");
    expect(profileEffectiveDescription({ name: "personal", description: "Private" })).toBe("Private");
    expect(profileIsHidden({ name: "personal" })).toBe(false);
    expect(profileBotMeta({ name: "bad", ui_meta: { "hermes-bots": "invalid" } })).toBeNull();
  });
  it("uses the exact upstream profile name validator", () => {
    expect(validateProfileName("my-agent_2")).toBeNull();
    expect(validateProfileName("bad name")).toBe("Only letters, numbers, hyphens, and underscores allowed");
    expect(validateProfileName("has.dot")).not.toBeNull();
    expect(validateProfileName("")).not.toBeNull();
  });
});
