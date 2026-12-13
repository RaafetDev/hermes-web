import { describe, expect, it } from "vitest";
import {
  clearSharedComposerDraft,
  readSharedComposerDraft,
  SHARED_COMPOSER_DRAFT_KEY,
  writeSharedComposerDraft,
  type SharedDraftStorage
} from "./sharedDraftStore";

function createStorage(): SharedDraftStorage {
  const values = new Map<string, string>();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value); },
    removeItem: key => { values.delete(key); }
  };
}

describe("shared composer draft storage", () => {
  it("round-trips a pending share draft and removes it after consumption", () => {
    const storage = createStorage();
    expect(writeSharedComposerDraft(storage, "Review this link")).toBe(true);
    expect(readSharedComposerDraft(storage)).toBe("Review this link");
    clearSharedComposerDraft(storage);
    expect(readSharedComposerDraft(storage)).toBeNull();
  });

  it("does not store blank content or treat unavailable storage as an error", () => {
    const storage = createStorage();
    expect(writeSharedComposerDraft(storage, "  ")).toBe(false);
    expect(readSharedComposerDraft(storage)).toBeNull();
    expect(writeSharedComposerDraft(null, "content")).toBe(false);
    expect(readSharedComposerDraft(null)).toBeNull();
    clearSharedComposerDraft(null);
  });

  it("fails closed when browser storage throws", () => {
    const storage: SharedDraftStorage = {
      getItem: () => { throw new Error("blocked"); },
      setItem: () => { throw new Error("blocked"); },
      removeItem: () => { throw new Error("blocked"); }
    };
    expect(readSharedComposerDraft(storage)).toBeNull();
    expect(writeSharedComposerDraft(storage, "content")).toBe(false);
    expect(() => clearSharedComposerDraft(storage)).not.toThrow();
  });

  it("uses a namespaced storage key", () => {
    expect(SHARED_COMPOSER_DRAFT_KEY).toBe("hermes-web:shared-composer-draft:v1");
  });
});
