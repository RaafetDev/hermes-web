import { describe, expect, it, vi } from "vitest";
import { BrowserNotificationService, type NotificationEnvironment, type NotificationStorage } from "./notificationService";

class MemoryStorage implements NotificationStorage {
  values = new Map<string, string>();
  getItem(key: string): string | null { return this.values.get(key) ?? null; }
  setItem(key: string, value: string): void { this.values.set(key, value); }
}
function environment(overrides: Partial<NotificationEnvironment> = {}) {
  const show = vi.fn();
  const env: NotificationEnvironment = {
    permission: () => "granted",
    requestPermission: async () => "granted",
    isHidden: () => true,
    show,
    ...overrides
  };
  return { env, show };
}

describe("BrowserNotificationService", () => {
  it("defaults to disabled and persists the user's completion opt-in", () => {
    const storage = new MemoryStorage();
    const service = new BrowserNotificationService(storage, environment().env);
    expect(service.getPreferences()).toEqual({ notifySessionCompletions: false });
    service.setNotifySessionCompletions(true);
    expect(service.getPreferences().notifySessionCompletions).toBe(true);
    expect(new BrowserNotificationService(storage, environment().env).getPreferences().notifySessionCompletions).toBe(true);
  });

  it("requests browser permission through the environment adapter", async () => {
    const requestPermission = vi.fn(async () => "granted" as const);
    const { env } = environment({ requestPermission });
    const service = new BrowserNotificationService(new MemoryStorage(), env);
    await expect(service.requestPermission()).resolves.toBe("granted");
    expect(requestPermission).toHaveBeenCalledOnce();
  });

  it("posts only hidden-tab completions when enabled and permission is granted", () => {
    const { env, show } = environment();
    const service = new BrowserNotificationService(new MemoryStorage(), env);
    service.setNotifySessionCompletions(true);
    expect(service.notifySessionCompletion({ sessionId: "s1", completionId: "c1", text: "Answer\nready" })).toBe(true);
    expect(show).toHaveBeenCalledWith("Hermes", { body: "Answer ready", tag: "hermes-session-completion-c1" }, expect.any(Function));
    expect(service.notifySessionCompletion({ sessionId: "s1", completionId: "c1", text: "duplicate" })).toBe(false);
    expect(show).toHaveBeenCalledTimes(1);
  });

  it("suppresses visible-tab, denied-permission, disabled and paused completions", () => {
    const visible = environment({ isHidden: () => false });
    const denied = environment({ permission: () => "denied" });
    const { env, show } = environment();
    const service = new BrowserNotificationService(new MemoryStorage(), env);
    expect(service.notifySessionCompletion({ sessionId: "s" })).toBe(false);
    service.setNotifySessionCompletions(true);
    expect(new BrowserNotificationService(new MemoryStorage(), visible.env).setNotifySessionCompletions(true)).toMatchObject({ notifySessionCompletions: true });
    expect(new BrowserNotificationService(new MemoryStorage(), visible.env).notifySessionCompletion({ sessionId: "visible" })).toBe(false);
    expect(new BrowserNotificationService(new MemoryStorage(), denied.env).setNotifySessionCompletions(true)).toMatchObject({ notifySessionCompletions: true });
    const deniedService = new BrowserNotificationService(new MemoryStorage(), denied.env);
    deniedService.setNotifySessionCompletions(true);
    expect(deniedService.notifySessionCompletion({ sessionId: "denied" })).toBe(false);
    expect(service.notifySessionCompletion({ sessionId: "paused", paused: true })).toBe(false);
    expect(show).not.toHaveBeenCalled();
  });

  it("returns false rather than crashing when browser notification construction fails", () => {
    const { env, show } = environment({ show: () => { throw new Error("permission revoked"); } });
    const service = new BrowserNotificationService(new MemoryStorage(), env);
    service.setNotifySessionCompletions(true);
    expect(service.notifySessionCompletion({ sessionId: "s" })).toBe(false);
  });
});
