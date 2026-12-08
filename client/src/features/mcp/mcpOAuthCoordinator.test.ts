import { describe, expect, it, vi } from "vitest";
import { McpOAuthCoordinator, type McpOAuthService } from "./mcpOAuthCoordinator";

function service(cancelResult: { ok?: boolean } = { ok: true }): McpOAuthService {
  return {
    startOAuth: vi.fn(async (name: string) => ({ flowId: name + "-flow", serverName: name, authorizationUrl: "https://auth.example/", status: "authorization_required" })),
    getOAuthFlow: vi.fn(async (flowId: string) => ({ flowId, serverName: "remote", status: "authorization_required" })),
    cancelOAuthFlow: vi.fn(async () => cancelResult)
  };
}

describe("McpOAuthCoordinator", () => {
  it("resolves the pending flow ID when a session is abandoned before its start begins", async () => {
    const coordinator = new McpOAuthCoordinator();
    const { session } = coordinator.begin(service(), "scope");
    const flowId = session.flowId;
    coordinator.abandon(session);
    await expect(flowId).resolves.toBeNull();
    expect(session.abortController.signal.aborted).toBe(true);
  });

  it("captures the service used to start the flow and cancels its eventual ID after dismissal", async () => {
    const original = service();
    const coordinator = new McpOAuthCoordinator();
    const { session } = coordinator.begin(original, "scope-a");
    const cleanup = coordinator.cancel();
    session.resolveFlowId("flow-1");
    expect(await cleanup).toBe(true);
    expect(original.cancelOAuthFlow).toHaveBeenCalledWith("flow-1");
  });

  it("aborts an in-flight start when its session is cancelled", async () => {
    const coordinator = new McpOAuthCoordinator();
    const { session } = coordinator.begin(service(), "scope");
    const cleanup = coordinator.cancel();
    expect(session.abortController.signal.aborted).toBe(true);
    session.resolveFlowId(null);
    expect(await cleanup).toBe(true);
  });

  it("does not let an old flow own a changed connection or profile", async () => {
    const coordinator = new McpOAuthCoordinator();
    const { session } = coordinator.begin(service(), "scope-a");
    expect(coordinator.owns(session, "scope-a")).toBe(true);
    expect(coordinator.owns(session, "scope-b")).toBe(false);
    const cleanup = coordinator.cancel();
    session.resolveFlowId(null);
    await cleanup;
    expect(coordinator.owns(session, "scope-a")).toBe(false);
  });

  it("serializes a new flow behind cleanup of the previous flow", async () => {
    const oldService = service();
    const nextService = service();
    const coordinator = new McpOAuthCoordinator();
    const first = coordinator.begin(oldService, "scope");
    const second = coordinator.begin(nextService, "scope");
    first.session.resolveFlowId("old-flow");
    expect(await second.previousCleanup).toBe(true);
    expect(oldService.cancelOAuthFlow).toHaveBeenCalledWith("old-flow");
    expect(coordinator.owns(second.session, "scope")).toBe(true);
  });

  it("retains and retries failed cleanup before allowing a later flow", async () => {
    const cancel = vi.fn()
      .mockResolvedValueOnce({ ok: false })
      .mockResolvedValueOnce({ ok: true });
    const firstService = { ...service(), cancelOAuthFlow: cancel };
    const nextService = service();
    const coordinator = new McpOAuthCoordinator();
    const first = coordinator.begin(firstService, "scope");
    const firstCleanup = coordinator.cancel();
    first.session.resolveFlowId("flow-retry");
    expect(await firstCleanup).toBe(false);

    const second = coordinator.begin(nextService, "scope");
    expect(await second.previousCleanup).toBe(true);
    expect(cancel).toHaveBeenCalledTimes(2);
    expect(cancel).toHaveBeenLastCalledWith("flow-retry");
    expect(coordinator.owns(second.session, "scope")).toBe(true);
  });

  it("treats terminal flows as complete and never cancels them", async () => {
    const api = service();
    const coordinator = new McpOAuthCoordinator();
    const { session } = coordinator.begin(api, "scope");
    session.resolveFlowId("done");
    coordinator.markTerminal(session);
    expect(await coordinator.cancel()).toBe(true);
    expect(api.cancelOAuthFlow).not.toHaveBeenCalled();
  });

  it("reports failed cleanup without exposing the authorization secret", async () => {
    const onFailure = vi.fn();
    const coordinator = new McpOAuthCoordinator(onFailure);
    const { session } = coordinator.begin(service({ ok: false }), "scope");
    const cleanup = coordinator.cancel();
    session.resolveFlowId("flow-id");
    expect(await cleanup).toBe(false);
    expect(onFailure).toHaveBeenCalledOnce();
  });
});
