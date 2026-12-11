import { describe, expect, it } from "vitest";
import {
  DaybreakPreferenceController,
  isDaybreakListed,
  parseDaybreakConfigValue,
  type DaybreakConfigMethod
} from "./daybreakPreference";

describe("Daybreak preference", () => {
  it("parses only supported boolean and string forms", () => {
    for (const value of [true, "true", "1", "on", "yes", " YES "]) {
      expect(parseDaybreakConfigValue({ value })).toBe(true);
    }
    for (const value of [false, "false", "0", "off", "no", " OFF "]) {
      expect(parseDaybreakConfigValue({ value })).toBe(false);
    }
    for (const raw of [null, {}, { value: 1 }, { value: "enabled" }, { value: null }]) {
      expect(parseDaybreakConfigValue(raw)).toBeNull();
    }
  });

  it("is eligible only when a catalog model advertises daybreak=true", () => {
    expect(isDaybreakListed([{ capabilities: null }])).toBe(false);
    expect(isDaybreakListed([{ capabilities: { model: { daybreak: false } } }])).toBe(false);
    expect(isDaybreakListed([{ capabilities: { model: { daybreak: true } } }])).toBe(true);
  });

  it("syncs the profile value only while the captured scope and read generation remain current", async () => {
    let scope = "profile-a";
    const methods: DaybreakConfigMethod[] = [];
    const controller = new DaybreakPreferenceController(async method => {
      methods.push(method);
      return { key: "daybreak", value: "yes" };
    }, () => scope);
    await controller.sync(true);
    expect(methods).toEqual(["config.get"]);
    expect(controller.snapshot).toMatchObject({ enabled: true, pending: false });
    scope = "profile-b";
    await controller.sync(true);
    expect(controller.snapshot.enabled).toBe(true);
    controller.reset();
    expect(controller.snapshot).toEqual({ enabled: false, pending: false, error: null });
  });

  it("serializes rapid toggles in click order and exposes only the latest value", async () => {
    const calls: Array<{ method: string; value?: string }> = [];
    let confirmed = false;
    const controller = new DaybreakPreferenceController(async (method, params) => {
      calls.push({ method, value: typeof params.value === "string" ? params.value : undefined });
      if (method === "config.get") return { key: "daybreak", value: confirmed };
      confirmed = params.value === "true";
      return { key: "daybreak", value: confirmed };
    }, () => "profile-a");
    await controller.sync(true);
    await Promise.all([controller.set(true, true), controller.set(false, true), controller.set(true, true)]);
    expect(calls.filter(call => call.method === "config.set").map(call => call.value)).toEqual(["true", "false", "true"]);
    expect(controller.snapshot).toMatchObject({ enabled: true, pending: false, error: null });
  });

  it("does not let an older read overwrite a write started after it", async () => {
    let finishRead!: (value: unknown) => void;
    let confirmed = false;
    const controller = new DaybreakPreferenceController(async method => {
      if (method === "config.get") return await new Promise(resolve => { finishRead = resolve; });
      confirmed = true;
      return { key: "daybreak", value: true };
    }, () => "profile-a");
    const read = controller.sync(true);
    await controller.set(true, true);
    finishRead({ key: "daybreak", value: false });
    await read;
    expect(confirmed).toBe(true);
    expect(controller.snapshot.enabled).toBe(true);
  });

  it("rolls back the latest refused write to the last confirmed value", async () => {
    const controller = new DaybreakPreferenceController(async method => {
      if (method === "config.get") return { key: "daybreak", value: false };
      throw new Error("permission denied");
    }, () => "profile-a");
    await controller.sync(true);
    await controller.set(true, true);
    expect(controller.snapshot).toMatchObject({
      enabled: false,
      pending: false,
      error: "Could not change Daybreak: permission denied"
    });
  });

  it("fences queued writes when the profile scope changes", async () => {
    let scope = "profile-a";
    const calls: string[] = [];
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>(resolve => { releaseFirst = resolve; });
    const controller = new DaybreakPreferenceController(async (method, params) => {
      calls.push(method + ":" + String(params.value ?? ""));
      if (method === "config.set" && params.value === "true") {
        await firstGate;
        return { key: "daybreak", value: true };
      }
      return { key: "daybreak", value: false };
    }, () => scope);
    const first = controller.set(true, true);
    await Promise.resolve();
    await Promise.resolve();
    const second = controller.set(false, true);
    scope = "profile-b";
    controller.reset();
    releaseFirst();
    await Promise.all([first, second]);
    expect(calls).toEqual(["config.set:true"]);
    expect(controller.snapshot).toEqual({ enabled: false, pending: false, error: null });
  });

  it("rejects malformed config.set acknowledgements and restores confirmed state", async () => {
    const controller = new DaybreakPreferenceController(async method =>
      method === "config.get" ? { key: "daybreak", value: false } : { key: "other", value: true },
    () => "profile-a");
    await controller.sync(true);
    await controller.set(true, true);
    expect(controller.snapshot).toMatchObject({ enabled: false, error: "Could not change Daybreak: Invalid daybreak config.set response" });
  });
});
