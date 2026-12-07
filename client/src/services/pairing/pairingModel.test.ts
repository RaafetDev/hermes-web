import { describe, expect, it } from "vitest";
import {
  formatPairingAge,
  normalizePairingResponse,
  pairingItemKey
} from "@hermes-web/shared/types";

describe("pairing model source parity", () => {
  it("normalizes missing pending and approved collections", () => {
    expect(normalizePairingResponse({})).toEqual({ pending: [], approved: [] });
  });

  it("preserves server request identifiers and stable item keys", () => {
    const response = normalizePairingResponse({
      pending: [{ platform: "telegram", request_id: "r-1", user_id: "u-1" }],
      approved: [{ platform: "discord", user_id: "u-2" }]
    });
    expect(pairingItemKey(response.pending[0]!)).toBe("telegram_r-1");
    expect(pairingItemKey(response.approved[0]!)).toBe("discord_u-2");
  });

  it("formats request age using the Android minute/hour rule", () => {
    expect(formatPairingAge(12)).toBe("12m ago");
    expect(formatPairingAge(125)).toBe("2h 5m ago");
  });
});
