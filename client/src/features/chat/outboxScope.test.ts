import { describe, expect, it } from "vitest";
import { deriveOutboxScope } from "./outboxScope";

describe("deriveOutboxScope", () => {
  it("is stable for the same endpoint and identity", async () => {
    const first = await deriveOutboxScope("https://dashboard.example/", "token:secret-token");
    const second = await deriveOutboxScope("https://dashboard.example", "token:secret-token");
    expect(first).toBe(second);
  });

  it("separates identities on the same dashboard", async () => {
    const first = await deriveOutboxScope("https://dashboard.example/", "token:first");
    const second = await deriveOutboxScope("https://dashboard.example/", "token:second");
    expect(first).not.toBe(second);
  });

  it("never includes the raw authentication identity", async () => {
    const identity = "password:user:private-password";
    const scope = await deriveOutboxScope("https://dashboard.example/", identity);
    expect(scope).not.toContain(identity);
    expect(scope).not.toContain("private-password");
  });
});
