import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { decorateGatewayProfileParams } from "./profileScope.js";

describe("WsProfileParams parity", () => {
  it("decorates only profile-scoped gateway methods", () => {
    assert.deepEqual(decorateGatewayProfileParams("session.list", {}, "work"), { profile: "work" });
    assert.deepEqual(decorateGatewayProfileParams("projects.list", {}, "work"), { profile: "work" });
    assert.deepEqual(decorateGatewayProfileParams("gateway.ping", {}, "work"), {});
    assert.deepEqual(decorateGatewayProfileParams("client.capabilities", {}, "work"), {});
  });

  it("preserves explicit profile and the original params object when no injection is needed", () => {
    const explicit = { profile: "archive", limit: 10 };
    assert.strictEqual(decorateGatewayProfileParams("session.list", explicit, "work"), explicit);
    const global = { reason: "health-check" };
    assert.strictEqual(decorateGatewayProfileParams("gateway.ping", global, "work"), global);
    assert.strictEqual(decorateGatewayProfileParams("session.list", global, null), global);
  });
});
