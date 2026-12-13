import { describe, expect, it } from "vitest";
import {
  EMPTY_PROFILE_LOCK_POLICY,
  PROFILE_LOCK_MAX_ATTEMPTS,
  PROFILE_LOCKOUT_MS,
  allowsProfileLockActiveProfile,
  allowsProfileLockConnection,
  allowsProfileLockDestination,
  allowsProfileLockRpc,
  allowsProfileLockSlashCommand,
  createProfileLockPolicy,
  isValidProfileLockPin,
  verifyProfileLockPin,
  type ProfileLockPolicy,
  type ProfileLockTarget
} from "./profileLockPolicy";

const target: ProfileLockTarget = { connectionProfileId: "connection-a", profileName: "work" };

describe("profile lock policy primitives", () => {
  it("accepts only 4–8 ASCII digits", () => {
    expect(isValidProfileLockPin("1234")).toBe(true);
    expect(isValidProfileLockPin("12345678")).toBe(true);
    for (const pin of ["", "123", "123456789", "12a4", "١٢٣٤", " 1234"]) {
      expect(isValidProfileLockPin(pin)).toBe(false);
    }
  });

  it("allows only the source-defined destinations while locked", () => {
    expect(allowsProfileLockDestination(true, "chat")).toBe(true);
    expect(allowsProfileLockDestination(true, "settings-appearance")).toBe(true);
    expect(allowsProfileLockDestination(true, "plugins")).toBe(false);
    expect(allowsProfileLockDestination(false, "plugins")).toBe(true);
  });

  it("pins active server and connection profiles to the saved target", () => {
    expect(allowsProfileLockActiveProfile(true, target, "work")).toBe(true);
    expect(allowsProfileLockActiveProfile(true, target, "personal")).toBe(false);
    expect(allowsProfileLockActiveProfile(true, target, null)).toBe(false);
    expect(allowsProfileLockConnection(true, target, "connection-a")).toBe(true);
    expect(allowsProfileLockConnection(true, target, null)).toBe(false);
    expect(allowsProfileLockConnection(false, target, null)).toBe(true);
  });

  it("blocks only global config writes through the source RPC rule", () => {
    expect(allowsProfileLockRpc(true, "config.set", { scope: "global" })).toBe(false);
    expect(allowsProfileLockRpc(true, "config.set", { scope: "session" })).toBe(true);
    expect(allowsProfileLockRpc(true, "sessions.list", {})).toBe(true);
    expect(allowsProfileLockRpc(false, "config.set", { scope: "global" })).toBe(true);
  });

  it("allows the source slash-command set but rejects global overrides", () => {
    expect(allowsProfileLockSlashCommand(true, "/status")).toBe(true);
    expect(allowsProfileLockSlashCommand(true, "/model gpt-example")).toBe(true);
    expect(allowsProfileLockSlashCommand(true, "/model --global gpt-example")).toBe(false);
    expect(allowsProfileLockSlashCommand(true, "/config set x")).toBe(false);
    expect(allowsProfileLockSlashCommand(false, "/config set x")).toBe(true);
  });

  it("stores a salted PBKDF2 hash and never the PIN itself", async () => {
    const policy = await createProfileLockPolicy(target, "2468");
    expect(policy.enabled).toBe(true);
    expect(policy.target).toEqual(target);
    expect(policy.pinHash).not.toBe("2468");
    expect(policy.pinSalt).not.toBe("2468");
    expect(policy.pinHash).not.toBe(policy.pinSalt);
    expect(policy.pinHash).toMatch(/^[A-Za-z0-9+/]+=*$/);
    expect(policy.pinSalt).toMatch(/^[A-Za-z0-9+/]+=*$/);
  });

  it("unlocks only with the correct PIN", async () => {
    const policy = await createProfileLockPolicy(target, "2468");
    const wrong = await verifyProfileLockPin(policy, "1357", 1000);
    expect(wrong.result).toEqual({ kind: "wrong-pin", attemptsLeft: 4 });
    expect(wrong.nextPolicy.failedAttempts).toBe(1);
    const right = await verifyProfileLockPin(policy, "2468", 1000);
    expect(right.result).toEqual({ kind: "unlocked" });
    expect(right.nextPolicy).toEqual(EMPTY_PROFILE_LOCK_POLICY);
  });

  it("starts a 30-second cooldown after five failed attempts", async () => {
    const policy = await createProfileLockPolicy(target, "2468");
    const almostLocked: ProfileLockPolicy = { ...policy, failedAttempts: PROFILE_LOCK_MAX_ATTEMPTS - 1 };
    const attempt = await verifyProfileLockPin(almostLocked, "0000", 5000);
    expect(attempt.result).toEqual({ kind: "cooling-down", retryAtMs: 5000 + PROFILE_LOCKOUT_MS });
    expect(attempt.nextPolicy.failedAttempts).toBe(0);
    const duringCooldown = await verifyProfileLockPin(attempt.nextPolicy, "2468", 5000 + 1000);
    expect(duringCooldown.result).toEqual({ kind: "cooling-down", retryAtMs: 5000 + PROFILE_LOCKOUT_MS });
  });

  it("fails closed when an enabled policy is unreadable", async () => {
    const unreadable: ProfileLockPolicy = {
      enabled: true, target: null, pinHash: null, pinSalt: null, failedAttempts: 0, lockoutUntilMs: 0
    };
    const result = await verifyProfileLockPin(unreadable, "2468", 1000);
    expect(result.result).toEqual({ kind: "failed" });
    expect(result.nextPolicy.enabled).toBe(true);
  });

  it("does not mutate the policy when the lock is disabled", async () => {
    const result = await verifyProfileLockPin({ ...EMPTY_PROFILE_LOCK_POLICY }, "2468", 1000);
    expect(result.result).toEqual({ kind: "unlocked" });
    expect(result.nextPolicy).toEqual(EMPTY_PROFILE_LOCK_POLICY);
  });
});
