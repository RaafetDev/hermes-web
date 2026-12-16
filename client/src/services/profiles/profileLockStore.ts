import {
  EMPTY_PROFILE_LOCK_POLICY,
  type ProfileLockPolicy
} from "./profileLockPolicy";

/** Minimal Web Storage contract, injectable so persistence behavior is testable. */
export interface ProfileLockStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const PROFILE_LOCK_STORAGE_KEY = "hermes-profile-lock-policy:v1";

/** An enabled but unreadable record must never be interpreted as an unlocked device. */
export const UNREADABLE_PROFILE_LOCK_POLICY: Readonly<ProfileLockPolicy> = Object.freeze({
  enabled: true,
  target: null,
  pinHash: null,
  pinSalt: null,
  failedAttempts: 0,
  lockoutUntilMs: 0
});

function browserStorage(): ProfileLockStorage | null {
  try {
    return typeof globalThis.localStorage === "undefined" ? null : globalThis.localStorage;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isBase64OfLength(value: unknown, expectedLength: number): value is string {
  if (typeof value !== "string" || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) return false;
  try {
    return atob(value).length === expectedLength;
  } catch {
    return false;
  }
}

function isSafeConnectionEndpoint(value: unknown): value is string {
  if (typeof value !== "string" || value.trim().length === 0) return false;
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && !url.username && !url.password;
  } catch {
    return false;
  }
}

function decodePolicy(raw: string): ProfileLockPolicy | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(value) ||
    typeof value.enabled !== "boolean" ||
    !Number.isSafeInteger(value.failedAttempts) ||
    (value.failedAttempts as number) < 0 ||
    (value.failedAttempts as number) > 4 ||
    !Number.isSafeInteger(value.lockoutUntilMs) ||
    (value.lockoutUntilMs as number) < 0) return null;

  if (!value.enabled) {
    if (value.target !== null || value.pinHash !== null || value.pinSalt !== null ||
      value.failedAttempts !== 0 || value.lockoutUntilMs !== 0) return null;
    return { ...EMPTY_PROFILE_LOCK_POLICY };
  }

  if (!isRecord(value.target) ||
    typeof value.target.profileName !== "string" ||
    value.target.profileName.trim().length === 0 ||
    !(value.target.connectionProfileId === null || typeof value.target.connectionProfileId === "string") ||
    (value.target.connectionEndpoint !== undefined && !isSafeConnectionEndpoint(value.target.connectionEndpoint)) ||
    !isBase64OfLength(value.pinHash, 32) ||
    !isBase64OfLength(value.pinSalt, 16)) return null;

  return {
    enabled: true,
    target: {
      connectionProfileId: value.target.connectionProfileId as string | null,
      ...(typeof value.target.connectionEndpoint === "string" ? { connectionEndpoint: value.target.connectionEndpoint } : {}),
      profileName: value.target.profileName
    },
    pinHash: value.pinHash,
    pinSalt: value.pinSalt,
    failedAttempts: value.failedAttempts as number,
    lockoutUntilMs: value.lockoutUntilMs as number
  };
}

/** Loads the device-local lock. Storage errors and corrupt records fail closed. */
export function loadProfileLockPolicy(
  storage: ProfileLockStorage | null = browserStorage()
): ProfileLockPolicy {
  if (!storage) return { ...UNREADABLE_PROFILE_LOCK_POLICY };
  try {
    const raw = storage.getItem(PROFILE_LOCK_STORAGE_KEY);
    if (raw === null) return { ...EMPTY_PROFILE_LOCK_POLICY };
    return decodePolicy(raw) ?? { ...UNREADABLE_PROFILE_LOCK_POLICY };
  } catch {
    return { ...UNREADABLE_PROFILE_LOCK_POLICY };
  }
}

/**
 * Writes and reads back a policy before reporting success. On any failure, best-effort
 * restoration preserves the prior record. Callers must not publish a state transition
 * unless this returns true.
 */
export function saveProfileLockPolicy(
  policy: ProfileLockPolicy,
  storage: ProfileLockStorage | null = browserStorage()
): boolean {
  if (!storage) return false;
  const encoded = JSON.stringify(policy);
  const validated = decodePolicy(encoded);
  if (!validated || JSON.stringify(validated) !== encoded) return false;

  let previous: string | null;
  try {
    previous = storage.getItem(PROFILE_LOCK_STORAGE_KEY);
  } catch {
    return false;
  }

  try {
    storage.setItem(PROFILE_LOCK_STORAGE_KEY, encoded);
    const persisted = storage.getItem(PROFILE_LOCK_STORAGE_KEY);
    const decoded = persisted === null ? null : decodePolicy(persisted);
    if (decoded && JSON.stringify(decoded) === encoded) return true;
  } catch {
    // Restore below; a Storage implementation may throw after partially writing.
  }

  try {
    if (previous === null) storage.removeItem(PROFILE_LOCK_STORAGE_KEY);
    else storage.setItem(PROFILE_LOCK_STORAGE_KEY, previous);
  } catch {
    // The caller still receives false and must keep the lock active in memory.
  }
  return false;
}
