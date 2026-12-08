import { describe, expect, it } from "vitest";
import {
  MemoryPendingAttachmentPersistence,
  PendingAttachmentStore
} from "./pendingAttachmentStore";

function file(name: string, content: string, type = "text/plain"): File {
  return new File([content], name, { type, lastModified: 1234 });
}

describe("PendingAttachmentStore", () => {
  it("restores exact file bytes and metadata after store recreation", async () => {
    const persistence = new MemoryPendingAttachmentPersistence();
    const first = new PendingAttachmentStore(persistence);
    await first.save("send-1", [file("notes.txt", "hello"), file("image.png", "pixels", "image/png")]);

    const recreated = new PendingAttachmentStore(persistence);
    const restored = await recreated.restore("send-1", [
      { name: "notes.txt", mimeType: "text/plain", size: 5 },
      { name: "image.png", mimeType: "image/png", size: 6 }
    ]);

    expect(restored?.map((item) => [item.name, item.type, item.size, item.lastModified])).toEqual([
      ["notes.txt", "text/plain", 5, 1234],
      ["image.png", "image/png", 6, 1234]
    ]);
    await expect(restored?.[0]?.text()).resolves.toBe("hello");
    await expect(restored?.[1]?.text()).resolves.toBe("pixels");
  });

  it("refuses partial or mismatched recovery instead of returning incomplete files", async () => {
    const store = new PendingAttachmentStore(new MemoryPendingAttachmentPersistence());
    await store.save("send-2", [file("one.txt", "one")]);
    await expect(store.restore("send-2", [
      { name: "one.txt", mimeType: "text/plain", size: 3 },
      { name: "two.txt", mimeType: "text/plain", size: 3 }
    ])).resolves.toBeNull();
    await expect(store.restore("send-2", [
      { name: "one.txt", mimeType: "application/pdf", size: 3 }
    ])).resolves.toBeNull();
  });

  it("removes stored bytes when the owning receipt is removed", async () => {
    const store = new PendingAttachmentStore(new MemoryPendingAttachmentPersistence());
    await store.save("send-3", [file("one.txt", "one")]);
    await store.remove("send-3");
    await expect(store.restore("send-3", [
      { name: "one.txt", mimeType: "text/plain", size: 3 }
    ])).resolves.toBeNull();
  });

  it("prunes byte snapshots after their send receipt has been removed", async () => {
    const store = new PendingAttachmentStore(new MemoryPendingAttachmentPersistence());
    await store.save("active-send", [file("active.txt", "active")]);
    await store.save("orphan-send", [file("orphan.txt", "orphan")]);

    await store.prune(new Set(["active-send"]));

    await expect(store.restore("active-send", [
      { name: "active.txt", mimeType: "text/plain", size: 6 }
    ])).resolves.toHaveLength(1);
    await expect(store.restore("orphan-send", [
      { name: "orphan.txt", mimeType: "text/plain", size: 6 }
    ])).resolves.toBeNull();
  });

  it("identifies memory-only persistence as non-durable", () => {
    expect(new PendingAttachmentStore(new MemoryPendingAttachmentPersistence()).durable).toBe(false);
  });
});
