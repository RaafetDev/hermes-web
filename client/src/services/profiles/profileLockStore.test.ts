import { describe, expect, it } from "vitest";
import {
  EMPTY_PROFILE_LOCK_POLICY,
  createProfileLockPolicy,
  verifyProfileLockPin,
  type ProfileLockPolicy
} from "./profileLockPolicy";
import {
  PROFILE_LOCK_STORAGE_KEY,
  UNREADABLE_PROFILE_LOCK_POLICY,
  loadProfileLockPolicy,
  saveProfileLockPolicy,
  type ProfileLockStorage
} from "./profileLockStore";

class MemoryStorage implements ProfileLockStorage {
  readonly values = new Map<string, string>();
  failReads = false;
  failWrites = false;
  corruptNextRead = false;
  corruptReadAfterWrite = false;

  getItem(key: string): string | null {
    if (this.failReads) throw new Error("storage read denied");
    if (this.corruptNextRead) {
      this.corruptNextRead = false;
      this.corruptReadAfterWrite = false;
      return "{corrupt";
    }
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    if (this.failWrites) throw new Error("storage write denied");
    this.values.set(key, value);
    if (this.corruptReadAfterWrite) this.corruptNextRead = true;
  }

  removeItem(key: string): void {
    if (this.failWrites) throw new Error("storage remove denied");
    this.values.delete(key);
  }
}

const target = { connectionProfileId: "connection-a", connectionEndpoint: "https://dashboard.test/hermes", profileName: "work" };

describe("profile lock persistent store", () => {
  it("starts unlocked only when no record exists", () => {
    expect(loadProfileLockPolicy(new MemoryStorage())).toEqual(EMPTY_PROFILE_LOCK_POLICY);
  });

  it("round-trips an enabled policy without persisting the PIN", async () => {
    const storage = new MemoryStorage();
    const policy = await createProfileLockPolicy(target, "2468");
    expect(saveProfileLockPolicy(policy, storage)).toBe(true);
    expect(loadProfileLockPolicy(storage)).toEqual(policy);
    expect(storage.values.get(PROFILE_LOCK_STORAGE_KEY)).not.toContain("2468");
  });

  it("restores the policy after a simulated application reload", async () => {
    const storage = new MemoryStorage();
    const policy = await createProfileLockPolicy(target, "2468");
    expect(saveProfileLockPolicy(policy, storage)).toBe(true);
    const reloaded = loadProfileLockPolicy(storage);
    expect(reloaded.enabled).toBe(true);
    expect(reloaded.target).toEqual(target);
    expect(reloaded.pinHash).toBe(policy.pinHash);
  });

  it("persists failed attempts and cooldown across reloads", async () => {
    const storage = new MemoryStorage();
    const policy = await createProfileLockPolicy(target, "2468");
    let currentPolicy: ProfileLockPolicy = policy;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const result = await verifyProfileLockPin(currentPolicy, "0000", 10_000);
      currentPolicy = result.nextPolicy;
    }
    expect(currentPolicy.lockoutUntilMs).toBe(40_000);
    expect(saveProfileLockPolicy(currentPolicy, storage)).toBe(true);
    const restored = loadProfileLockPolicy(storage);
    const correctDuringCooldown = await verifyProfileLockPin(restored, "2468", 11_000);
    expect(correctDuringCooldown.result).toEqual({ kind: "cooling-down", retryAtMs: 40_000 });
  });

  it("fails closed for malformed JSON and malformed enabled records", () => {
    const storage = new MemoryStorage();
    storage.values.set(PROFILE_LOCK_STORAGE_KEY, "{");
    expect(loadProfileLockPolicy(storage)).toEqual(UNREADABLE_PROFILE_LOCK_POLICY);
    storage.values.set(PROFILE_LOCK_STORAGE_KEY, JSON.stringify({ enabled: true, target: null }));
    expect(loadProfileLockPolicy(storage)).toEqual(UNREADABLE_PROFILE_LOCK_POLICY);
    storage.values.set(PROFILE_LOCK_STORAGE_KEY, JSON.stringify({ enabled: true, target: { profileName: "work", connectionProfileId: null, connectionEndpoint: "javascript:alert(1)" }, pinHash: "x", pinSalt: "y", failedAttempts: 0, lockoutUntilMs: 0 }));
    expect(loadProfileLockPolicy(storage)).toEqual(UNREADABLE_PROFILE_LOCK_POLICY);
  });

  it("fails closed when storage cannot be read or is unavailable", () => {
    const storage = new MemoryStorage();
    storage.failReads = true;
    expect(loadProfileLockPolicy(storage)).toEqual(UNREADABLE_PROFILE_LOCK_POLICY);
    expect(loadProfileLockPolicy(null)).toEqual(UNREADABLE_PROFILE_LOCK_POLICY);
  });

  it("does not report a successful enable when writes fail", async () => {
    const storage = new MemoryStorage();
    storage.failWrites = true;
    const policy = await createProfileLockPolicy(target, "2468");
    expect(saveProfileLockPolicy(policy, storage)).toBe(false);
    expect(storage.values.has(PROFILE_LOCK_STORAGE_KEY)).toBe(false);
  });

  it("keeps the previous enabled record when an unlock write fails", async () => {
    const storage = new MemoryStorage();
    const policy = await createProfileLockPolicy(target, "2468");
    expect(saveProfileLockPolicy(policy, storage)).toBe(true);
    const previous = storage.values.get(PROFILE_LOCK_STORAGE_KEY);
    storage.failWrites = true;
    expect(saveProfileLockPolicy({ ...EMPTY_PROFILE_LOCK_POLICY }, storage)).toBe(false);
    expect(storage.values.get(PROFILE_LOCK_STORAGE_KEY)).toBe(previous);
    expect(loadProfileLockPolicy(storage).enabled).toBe(true);
  });

  it("rejects an unexpected read-back value and restores the previous record", async () => {
    const storage = new MemoryStorage();
    const policy = await createProfileLockPolicy(target, "2468");
    expect(saveProfileLockPolicy(policy, storage)).toBe(true);
    const previous = storage.values.get(PROFILE_LOCK_STORAGE_KEY);
    storage.corruptReadAfterWrite = true;
    expect(saveProfileLockPolicy({ ...EMPTY_PROFILE_LOCK_POLICY }, storage)).toBe(false);
    expect(storage.values.get(PROFILE_LOCK_STORAGE_KEY)).toBe(previous);
  });

  it("rejects invalid in-memory policies before writing", () => {
    const storage = new MemoryStorage();
    const invalid = {
      enabled: true,
      target: null,
      pinHash: null,
      pinSalt: null,
      failedAttempts: 0,
      lockoutUntilMs: 0
    } as ProfileLockPolicy;
    expect(saveProfileLockPolicy(invalid, storage)).toBe(false);
    expect(storage.values.size).toBe(0);
  });
});
