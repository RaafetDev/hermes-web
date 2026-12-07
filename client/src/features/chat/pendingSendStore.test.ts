import { describe, expect, it } from "vitest";
import {
  ChatSendStore,
  MemoryPendingSendPersistence,
  canDemoteAcceptedReceipt,
  messagesWithoutUnconfirmedReceipts,
  needsRecovery,
  pendingSendIdsConfirmedByDurableAliases,
  pendingSendIdsConfirmedByRowIds,
  pendingSendIdsConfirmedBySubmissionIds,
  refusalReasonOf,
  type PendingSend
} from "./pendingSendStore";

function row(overrides: Partial<PendingSend> = {}): PendingSend {
  return {
    id: "send-1",
    scope: "https://dashboard.example",
    sessionId: "session-1",
    text: "hello",
    attachments: [],
    mode: "CORRECT",
    state: "QUEUED",
    createdAt: 100,
    attempts: 0,
    requiresAttachmentRecovery: false,
    userRowId: null,
    requiresExactReconciliation: false,
    userOrderingReleased: false,
    refusalReason: null,
    ...overrides
  };
}

describe("ChatSendStore", () => {
  it("requires initialization before use", () => {
    const store = new ChatSendStore(new MemoryPendingSendPersistence());
    expect(() => store.all()).toThrow("initialize()");
  });

  it("migrates ambiguous sends and quarantines legacy non-file attachments without replaying them", async () => {
    const persistence = new MemoryPendingSendPersistence([
      row({ id: "sending", state: "SENDING" }),
      row({ id: "accepted", state: "ACCEPTED" }),
      row({
        id: "legacy-content-uri",
        attachments: [{ uri: "content://provider/item/1", name: "image.png", mimeType: "image/png", size: 10 }]
      }),
      row({
        id: "file-uri",
        attachments: [{ uri: "FILE:///tmp/image.png", name: "image.png", mimeType: "image/png", size: 10 }]
      })
    ]);
    const store = new ChatSendStore(persistence);
    await store.initialize();

    const rows = store.all();
    expect(rows.find((item) => item.id === "sending")?.state).toBe("UNKNOWN");
    expect(rows.find((item) => item.id === "accepted")).toMatchObject({
      state: "ACCEPTED",
      requiresExactReconciliation: true
    });
    expect(rows.find((item) => item.id === "legacy-content-uri")).toMatchObject({
      state: "REJECTED",
      requiresAttachmentRecovery: true
    });
    expect(rows.find((item) => item.id === "file-uri")?.state).toBe("QUEUED");
  });

  it("persists put, update and remove across store recreation", async () => {
    const persistence = new MemoryPendingSendPersistence();
    const first = new ChatSendStore(persistence);
    await first.initialize();
    await first.put(row());
    await first.update("send-1", (item) => ({ ...item, attempts: 2, state: "UNKNOWN" }));

    const recreated = new ChatSendStore(persistence);
    await recreated.initialize();
    expect(recreated.all()).toMatchObject([{ id: "send-1", attempts: 2, state: "UNKNOWN" }]);

    await recreated.remove("send-1");
    expect(recreated.all()).toEqual([]);
  });

  it("dismisses only an exact UNKNOWN snapshot whose ordering was released", async () => {
    const store = new ChatSendStore(new MemoryPendingSendPersistence());
    await store.initialize();
    await store.put(row({ state: "UNKNOWN", userOrderingReleased: true }));

    const captured = store.all()[0]!;
    await store.update(captured.id, (item) => ({ ...item, refusalReason: "SESSION_NOT_OWNED" }));
    await expect(store.dismissReleasedUnknown(captured)).resolves.toBe(false);
    expect(store.all()).toHaveLength(1);

    const current = store.all()[0]!;
    await expect(store.dismissReleasedUnknown(current)).resolves.toBe(true);
    expect(store.all()).toEqual([]);
  });

  it("promotes a queued row to the head and clears released ordering", async () => {
    const store = new ChatSendStore(new MemoryPendingSendPersistence());
    await store.initialize();
    await store.put(row({ id: "first", createdAt: 1 }));
    await store.put(row({ id: "second", createdAt: 2, userOrderingReleased: true, state: "PARKED" }));

    await store.promote("second");
    expect(store.all().map((item) => item.id)).toEqual(["second", "first"]);
    expect(store.all()[0]).toMatchObject({ state: "QUEUED", userOrderingReleased: false });
  });

  it("parks only QUEUED rows in the exact scope and session", async () => {
    const store = new ChatSendStore(new MemoryPendingSendPersistence());
    await store.initialize();
    await store.put(row({ id: "same-session", state: "QUEUED" }));
    await store.put(row({ id: "other-session", sessionId: "session-2", state: "QUEUED" }));
    await store.put(row({ id: "other-scope", scope: "https://other.example", state: "QUEUED" }));
    await store.put(row({ id: "sending", state: "SENDING" }));

    await store.park("https://dashboard.example", "session-1");
    expect(store.all().find((item) => item.id === "same-session")?.state).toBe("PARKED");
    expect(store.all().find((item) => item.id === "other-session")?.state).toBe("QUEUED");
    expect(store.all().find((item) => item.id === "other-scope")?.state).toBe("QUEUED");
    expect(store.all().find((item) => item.id === "sending")?.state).toBe("SENDING");
  });
});

describe("pending-send receipt reconciliation", () => {
  it("confirms only exact gateway row IDs", () => {
    const pending = [
      row({ id: "exact", state: "ACCEPTED", userRowId: 17 }),
      row({ id: "different", state: "ACCEPTED", userRowId: 18 }),
      row({ id: "idless", state: "UNKNOWN" })
    ];
    expect(pendingSendIdsConfirmedByRowIds(new Set([17]), pending)).toEqual(new Set(["exact"]));
  });

  it("confirms only exact submission IDs for session-authority rows", () => {
    const pending = [
      row({ id: "submission-a", state: "ACCEPTED" }),
      row({ id: "submission-b", state: "UNKNOWN" }),
      row({ id: "queued", state: "QUEUED" })
    ];
    expect(pendingSendIdsConfirmedBySubmissionIds(new Set(["submission-a", "submission-b", "queued"]), pending))
      .toEqual(new Set(["submission-a", "submission-b"]));
  });

  it("uses durable aliases only when exact receipt identity is not required", () => {
    const pending = [
      row({ id: "local-alias", state: "ACCEPTED" }),
      row({ id: "unknown-alias", state: "UNKNOWN" }),
      row({ id: "exact-required", state: "ACCEPTED", requiresExactReconciliation: true }),
      row({ id: "row-id", state: "ACCEPTED", userRowId: 99 }),
      row({ id: "queued", state: "QUEUED" })
    ];
    const aliases = [
      { id: "local-alias", role: "USER", canonicalRestId: "rest-1" },
      { id: "unknown-alias", role: "USER", canonicalRestId: "rest-2" },
      { id: "exact-required", role: "USER", canonicalRestId: "rest-3" },
      { id: "row-id", role: "USER", canonicalRestId: "rest-4", serverRowId: 100 },
      { id: "row-id-exact", role: "USER", canonicalRestId: "rest-5", serverRowId: 99 },
      { id: "submission-row", role: "USER", canonicalRestId: "rest-6", submissionId: "submission-match" }
    ];

    expect(pendingSendIdsConfirmedByDurableAliases(aliases, pending))
      .toEqual(new Set(["local-alias", "row-id"]));
    expect(pendingSendIdsConfirmedByDurableAliases(
      [{ id: "submission-row", role: "USER", canonicalRestId: "rest-6", submissionId: "submission-match" }],
      [row({ id: "submission-match", state: "UNKNOWN", requiresExactReconciliation: true })]
    )).toEqual(new Set(["submission-match"]));
  });

  it("hides only unconfirmed UNKNOWN/REJECTED local bubbles", () => {
    const messages = [
      { id: "unknown", role: "user", canonicalRestId: null },
      { id: "rejected", role: "user", canonicalRestId: null },
      { id: "durable", role: "user", canonicalRestId: "rest-1" },
      { id: "queued", role: "user", canonicalRestId: null }
    ];
    const pending = [
      row({ id: "unknown", state: "UNKNOWN" }),
      row({ id: "rejected", state: "REJECTED" }),
      row({ id: "queued", state: "QUEUED" })
    ];
    expect(messagesWithoutUnconfirmedReceipts(messages, pending).map((item) => item.id))
      .toEqual(["durable", "queued"]);
  });

  it("keeps receipts with exact row IDs from demotion and exposes recovery state", () => {
    expect(canDemoteAcceptedReceipt(row({ state: "ACCEPTED", userRowId: 8 }))).toBe(false);
    expect(canDemoteAcceptedReceipt(row({ state: "ACCEPTED" }))).toBe(true);
    expect(needsRecovery(row({ state: "SENDING" }))).toBe(false);
    expect(needsRecovery(row({ state: "ACCEPTED" }))).toBe(false);
    expect(needsRecovery(row({ state: "UNKNOWN" }))).toBe(true);
    expect(needsRecovery(row({ state: "REJECTED" }))).toBe(true);
  });

  it("extracts only a string-valued refusal reason", () => {
    expect(refusalReasonOf({ data: { reason: "SESSION_NOT_OWNED" } })).toBe("SESSION_NOT_OWNED");
    expect(refusalReasonOf({ data: { reason: 7 } })).toBeNull();
    expect(refusalReasonOf({ data: "SESSION_NOT_OWNED" })).toBeNull();
  });
});
