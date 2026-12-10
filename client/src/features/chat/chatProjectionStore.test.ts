import { describe, expect, it } from "vitest";
import {
  ChatLocalProjectionStore,
  MemoryChatProjectionPersistence
} from "./chatProjectionStore";

describe("ChatLocalProjectionStore", () => {
  it("persists and restores per-session gateway notices in timestamp order", async () => {
    const store = new ChatLocalProjectionStore(new MemoryChatProjectionPersistence(), false);
    await store.upsert({
      id: "notice-2", sessionId: "runtime-1", kind: "gateway_notice",
      content: "Second notice", status: "Gateway notice", createdAt: 20
    });
    await store.upsert({
      id: "notice-1", sessionId: "runtime-1", kind: "gateway_notice",
      content: "First notice", status: "Gateway notice", createdAt: 10
    });
    expect((await store.load("runtime-1")).map(row => row.content)).toEqual(["First notice", "Second notice"]);
    expect(await store.load("runtime-2")).toEqual([]);
  });

  it("upserts stable ids instead of duplicating replayed notices", async () => {
    const store = new ChatLocalProjectionStore(new MemoryChatProjectionPersistence(), false);
    const base = {
      id: "gateway-notice-55", sessionId: "runtime-1", kind: "gateway_notice" as const,
      status: "Gateway notice", createdAt: 10
    };
    await store.upsert({ ...base, content: "Original text" });
    await store.upsert({ ...base, content: "Updated text", createdAt: 11 });
    const rows = await store.load("runtime-1");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: base.id, content: "Updated text", createdAt: 11 });
  });

  it("serializes concurrent writes so independent event rows are not lost", async () => {
    const store = new ChatLocalProjectionStore(new MemoryChatProjectionPersistence(), false);
    await Promise.all(Array.from({ length: 12 }, (_, index) => store.upsert({
      id: "notice-" + index, sessionId: "runtime-1", kind: "gateway_notice",
      content: "notice " + index, status: "Gateway notice", createdAt: index
    })));
    expect(await store.load("runtime-1")).toHaveLength(12);
  });

  it("validates plugin metadata and limits stored directive attributes", async () => {
    const store = new ChatLocalProjectionStore(new MemoryChatProjectionPersistence(), false);
    await store.upsert({
      id: "plugin-card-1", sessionId: "runtime-1", kind: "plugin_card",
      content: "Card body", status: "Plugin card", createdAt: 12,
      pluginCard: {
        pluginId: "weather", cardId: "forecast",
        directiveName: "forecast",
        directiveAttrs: { city: "Algiers", units: "c" }
      }
    });
    expect(await store.load("runtime-1")).toMatchObject([
      { pluginCard: { pluginId: "weather", cardId: "forecast", directiveAttrs: { city: "Algiers", units: "c" } } }
    ]);
    await expect(store.upsert({
      id: "invalid-card", sessionId: "runtime-1", kind: "plugin_card",
      content: "Invalid", status: "Plugin card", createdAt: 13
    })).rejects.toThrow("Invalid local chat projection");
  });


  it("waits for pending projection writes before closing", async () => {
    class DelayedPersistence extends MemoryChatProjectionPersistence {
      private markStarted!: () => void;
      private release!: () => void;
      readonly started = new Promise<void>((resolve) => {
        this.markStarted = resolve;
      });
      private readonly gate = new Promise<void>((resolve) => {
        this.release = resolve;
      });

      override async save(sessionId: string, rows: Parameters<MemoryChatProjectionPersistence["save"]>[1]): Promise<void> {
        this.markStarted();
        await this.gate;
        await super.save(sessionId, rows);
      }

      finish(): void {
        this.release();
      }
    }

    const persistence = new DelayedPersistence();
    const store = new ChatLocalProjectionStore(persistence, false);
    const write = store.upsert({
      id: "notice", sessionId: "runtime-1", kind: "gateway_notice",
      content: "pending", status: "Gateway notice", createdAt: 1
    });
    await persistence.started;
    let closed = false;
    const closing = store.close().then(() => { closed = true; });
    await Promise.resolve();
    expect(closed).toBe(false);
    persistence.finish();
    await Promise.all([write, closing]);
    expect(closed).toBe(true);
    expect(await store.load("runtime-1")).toHaveLength(1);
  });

  it("removes deleted sessions and prunes orphaned projection records", async () => {
    const persistence = new MemoryChatProjectionPersistence();
    const store = new ChatLocalProjectionStore(persistence, false);
    for (const sessionId of ["runtime-1", "runtime-2"]) {
      await store.upsert({
        id: "notice", sessionId, kind: "gateway_notice",
        content: sessionId, status: "Gateway notice", createdAt: 1
      });
    }
    await store.prune(new Set(["runtime-1"]));
    expect(await store.load("runtime-1")).toHaveLength(1);
    expect(await store.load("runtime-2")).toEqual([]);
    await store.removeSession("runtime-1");
    expect(await store.load("runtime-1")).toEqual([]);
  });
});
