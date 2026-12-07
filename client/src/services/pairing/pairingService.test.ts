import { describe, expect, it, vi } from "vitest";
import { ServerEndpoint } from "../network/serverEndpoint";
import { HermesPairingService } from "./pairingService";

const endpoint = ServerEndpoint.parse("https://dashboard.test/proxy/");
const json = (value: unknown) => new Response(JSON.stringify(value), {
  status: 200, headers: { "content-type": "application/json" }
});

describe("HermesPairingService", () => {
  it("uses the exact pairing endpoints, profile query and request bodies", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ pending: [], approved: [] }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const service = new HermesPairingService({ endpoint, authentication: { mode: "cookie" }, profile: "work", fetcher });
    await service.getPairing();
    await service.approvePairing("telegram", "request-1");
    await service.revokePairing("telegram", "user-1");
    await service.clearPendingPairing();

    const calls = fetcher.mock.calls;
    expect(new URL(String(calls[0]![0])).pathname).toBe("/proxy/api/pairing");
    expect(new URL(String(calls[0]![0])).searchParams.get("profile")).toBe("work");
    expect(JSON.parse(String(calls[1]![1]?.body))).toEqual({ platform: "telegram", request_id: "request-1", profile: "work" });
    expect(JSON.parse(String(calls[2]![1]?.body))).toEqual({ platform: "telegram", user_id: "user-1", profile: "work" });
    expect(new URL(String(calls[3]![0])).pathname).toBe("/proxy/api/pairing/clear-pending");
    expect(new URL(String(calls[3]![0])).searchParams.get("profile")).toBe("work");
  });
});
