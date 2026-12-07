import { describe, expect, it } from "vitest";
import {
  canDemoteAcceptedReceipt,
  messagesWithoutUnconfirmedReceipts,
  pendingSendIdsConfirmedByDurableAliases,
  pendingSendIdsConfirmedByRowIds,
  pendingSendIdsConfirmedBySubmissionIds,
  pendingSendNeedsRecovery,
  refusalReasonOf,
  type DurableUserMessageIdentity,
  type PendingSendReceipt,
  type ReceiptMessageIdentity
} from "./pendingSendReconciliation";

function receipt(
  id: string,
  state: PendingSendReceipt["state"] = "ACCEPTED",
  overrides: Partial<PendingSendReceipt> = {}
): PendingSendReceipt {
  return {
    id,
    state,
    userRowId: null,
    requiresExactReconciliation: false,
    ...overrides
  };
}

function durable(
  id: string,
  overrides: Partial<DurableUserMessageIdentity> = {}
): DurableUserMessageIdentity {
  return {
    id,
    role: "USER",
    canonicalRestId: "rest-session-1",
    serverRowId: null,
    submissionId: null,
    ...overrides
  };
}

describe("pending send receipt reconciliation", () => {
  it("confirms only receipts whose durable aliases were already established", () => {
    const aliases = [
      durable("send-1"),
      durable("assistant-row", { role: "ASSISTANT" }),
      durable("not-durable", { canonicalRestId: null })
    ];
    expect(pendingSendIdsConfirmedByDurableAliases(
      aliases,
      [receipt("send-1"), receipt("assistant-row"), receipt("not-durable"), receipt("missing")]
    )).toEqual(new Set(["send-1"]));
  });

  it("does not confirm queued or parked sends from transcript aliases", () => {
    const aliases = [durable("queued"), durable("parked")];
    expect(pendingSendIdsConfirmedByDurableAliases(
      aliases,
      [receipt("queued", "QUEUED"), receipt("parked", "PARKED")]
    )).toEqual(new Set());
  });

  it("uses exact row IDs and never matches a different row", () => {
    expect(pendingSendIdsConfirmedByRowIds(
      new Set([334755]),
      [
        receipt("hit", "ACCEPTED", { userRowId: 334755 }),
        receipt("miss", "UNKNOWN", { userRowId: 999 })
      ]
    )).toEqual(new Set(["hit"]));
  });

  it("uses exact submission IDs for rewritten or attachment-only messages", () => {
    expect(pendingSendIdsConfirmedBySubmissionIds(
      new Set(["send-image", "send-text"]),
      [
        receipt("send-image", "ACCEPTED", { requiresExactReconciliation: true }),
        receipt("send-text", "UNKNOWN"),
        receipt("unrelated", "UNKNOWN")
      ]
    )).toEqual(new Set(["send-image", "send-text"]));
  });

  it("prefers exact row IDs over alias or submission matches", () => {
    const aliases = [durable("send-1", { serverRowId: 20, submissionId: "send-1" })];
    expect(pendingSendIdsConfirmedByDurableAliases(
      aliases,
      [receipt("send-1", "ACCEPTED", { userRowId: 10 })]
    )).toEqual(new Set());
  });

  it("does not confirm an idless UNKNOWN receipt through a loose alias", () => {
    expect(pendingSendIdsConfirmedByDurableAliases(
      [durable("send-1")],
      [receipt("send-1", "UNKNOWN")]
    )).toEqual(new Set());
  });

  it("does not demote a receipt with a server row ID", () => {
    expect(canDemoteAcceptedReceipt(receipt("with-row", "ACCEPTED", { userRowId: 7 }))).toBe(false);
    expect(canDemoteAcceptedReceipt(receipt("without-row"))).toBe(true);
  });

  it("hides only unconfirmed UNKNOWN/REJECTED local bubbles", () => {
    const messages: ReceiptMessageIdentity[] = [
      { id: "unknown", canonicalRestId: null },
      { id: "rejected", canonicalRestId: null },
      { id: "confirmed", canonicalRestId: "rest-1" },
      { id: "queued", canonicalRestId: null }
    ];
    const pending = [
      receipt("unknown", "UNKNOWN"),
      receipt("rejected", "REJECTED"),
      receipt("confirmed", "UNKNOWN"),
      receipt("queued", "QUEUED")
    ];
    expect(messagesWithoutUnconfirmedReceipts(messages, pending).map((message) => message.id))
      .toEqual(["confirmed", "queued"]);
  });

  it("classifies only QUEUED, PARKED, UNKNOWN and REJECTED as recovery items", () => {
    const states: PendingSendReceipt["state"][] = [
      "QUEUED", "PARKED", "SENDING", "ACCEPTED", "UNKNOWN", "REJECTED"
    ];
    expect(states.filter((state) => pendingSendNeedsRecovery(receipt(state, state))))
      .toEqual(["QUEUED", "PARKED", "UNKNOWN", "REJECTED"]);
  });

  it("accepts only string-valued structured refusal reasons", () => {
    expect(refusalReasonOf({ data: { reason: "SESSION_NOT_OWNED" } })).toBe("SESSION_NOT_OWNED");
    expect(refusalReasonOf({ data: { reason: 42 } })).toBeNull();
    expect(refusalReasonOf({ data: "SESSION_NOT_OWNED" })).toBeNull();
    expect(refusalReasonOf(null)).toBeNull();
  });
});
