// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  EMPTY_PROFILE_LOCK_POLICY,
  createProfileLockPolicy
} from "./profileLockPolicy";
import {
  PROFILE_LOCK_STORAGE_KEY,
  saveProfileLockPolicy
} from "./profileLockStore";
import {
  commitProfileLockPolicy,
  profileLockPolicyState,
  refreshProfileLockPolicy
} from "./profileLockRuntime";

const target = {
  connectionProfileId: "connection-a",
  connectionEndpoint: "https://dashboard.test/hermes",
  profileName: "work"
};

describe("profile lock runtime synchronization", () => {
  beforeEach(() => {
    localStorage.clear();
    refreshProfileLockPolicy();
  });

  it("refreshes policy state after another tab changes the persisted lock", async () => {
    const policy = await createProfileLockPolicy(target, "2468");
    expect(saveProfileLockPolicy(policy, localStorage)).toBe(true);

    const refreshed = refreshProfileLockPolicy();

    expect(refreshed).toEqual(policy);
    expect(profileLockPolicyState.value).toEqual(policy);
  });

  it("observes a lock removal from another tab", async () => {
    const policy = await createProfileLockPolicy(target, "2468");
    expect(saveProfileLockPolicy(policy, localStorage)).toBe(true);
    refreshProfileLockPolicy();

    localStorage.removeItem(PROFILE_LOCK_STORAGE_KEY);

    expect(refreshProfileLockPolicy()).toEqual(EMPTY_PROFILE_LOCK_POLICY);
    expect(profileLockPolicyState.value).toEqual(EMPTY_PROFILE_LOCK_POLICY);
  });

  it("publishes local changes only after persistence succeeds", async () => {
    const policy = await createProfileLockPolicy(target, "2468");
    expect(commitProfileLockPolicy(policy)).toBe(true);
    expect(profileLockPolicyState.value).toEqual(policy);

    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("storage unavailable");
    });
    try {
      expect(commitProfileLockPolicy(EMPTY_PROFILE_LOCK_POLICY)).toBe(false);
      expect(profileLockPolicyState.value).toEqual(policy);
    } finally {
      setItem.mockRestore();
    }
  });
});
