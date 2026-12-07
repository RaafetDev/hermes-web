import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { decorateGatewayProfileParams } from "./profileScope";

describe("WsProfileParams parity", () => {
  it("decorates only profile-scoped gateway methods", () => {
    expect(decorateGatewayProfileParams("session.list", {}, "work")).toEqual({ profile: "work" });
    expect(decorateGatewayProfileParams("projects.list", {}, "work")).toEqual({ profile: "work" });
    expect(decorateGatewayProfileParams("gateway.ping", {}, "work")).toEqual({});
    expect(decorateGatewayProfileParams("client.capabilities", {}, "work")).toEqual({});
  });

  it("preserves explicit profile and the original params object when no injection is needed", () => {
    const explicit = { profile: "archive", limit: 10 };
    expect(decorateGatewayProfileParams("session.list", explicit, "work")).toBe(explicit);
    const global = { reason: "health-check" };
    expect(decorateGatewayProfileParams("gateway.ping", global, "work")).toBe(global);
    expect(decorateGatewayProfileParams("session.list", global, null)).toBe(global);
  });
});
