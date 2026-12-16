/**
 * Source-faithful policy primitives for Android ProfileLock.kt / ProfileLockStore.kt.
 *
 * This module contains the policy and cryptographic primitives. Persistence is implemented
 * separately by profileLockStore.ts; callers must commit each returned policy successfully
 * before publishing a state transition. Runtime guards are browser-side restrictions, never
 * server authorization or a substitute for complete DataScope enforcement.
 */
export const PROFILE_LOCK_MIN_PIN_LENGTH = 4;
export const PROFILE_LOCK_MAX_PIN_LENGTH = 8;
export const PROFILE_LOCK_MAX_ATTEMPTS = 5;
export const PROFILE_LOCKOUT_MS = 30_000;
export const PROFILE_LOCK_HASH_ITERATIONS = 120_000;
const PROFILE_LOCK_HASH_BITS = 256;
const PROFILE_LOCK_HASH_ALGORITHM = "PBKDF2";
const PROFILE_LOCK_HASH_DIGEST = "SHA-256";

export interface ProfileLockTarget {
  /** Local connection profile id; null represents the default connection. */
  connectionProfileId: string | null;
  /** Browser port extension: exact dashboard endpoint used as the single local connection target. */
  connectionEndpoint?: string;
  /** Server-side Hermes profile name. */
  profileName: string;
}

export interface ProfileLockPolicy {
  enabled: boolean;
  /** Null on an enabled policy means unreadable and must fail closed. */
  target: ProfileLockTarget | null;
  pinHash: string | null;
  pinSalt: string | null;
  failedAttempts: number;
  lockoutUntilMs: number;
}

export type ProfileUnlockResult =
  | { kind: "unlocked" }
  | { kind: "wrong-pin"; attemptsLeft: number }
  | { kind: "cooling-down"; retryAtMs: number }
  | { kind: "failed" };

export interface ProfileLockVerification {
  result: ProfileUnlockResult;
  /** Persist this policy before exposing the result to the UI. */
  nextPolicy: ProfileLockPolicy;
}

export const EMPTY_PROFILE_LOCK_POLICY: Readonly<ProfileLockPolicy> = Object.freeze({
  enabled: false,
  target: null,
  pinHash: null,
  pinSalt: null,
  failedAttempts: 0,
  lockoutUntilMs: 0
});

/** Destinations intentionally available while the Android profile lock is active. */
export const PROFILE_LOCK_ALLOWED_DESTINATIONS: ReadonlySet<string> = new Set([
  "landing", "overview", "chat", "history", "sessions", "projects",
  "settings", "settings-appearance", "settings-language", "settings-chat",
  "settings-behavior", "settings-notifications", "settings-security", "settings-about"
]);

const SLASH_ALLOWED_WHILE_LOCKED = new Set([
  "/help", "/commands", "/status", "/usage", "/context", "/whoami", "/version",
  "/insights", "/title", "/retry", "/undo", "/compress", "/compact", "/btw",
  "/steer", "/queue", "/q", "/stop", "/interrupt", "/new", "/start", "/resume",
  "/history", "/fork", "/branch", "/model", "/reasoning", "/fast"
]);
const GLOBAL_FLAGS = new Set(["--global", "-g", "global"]);

export function isValidProfileLockPin(pin: string): boolean {
  return pin.length >= PROFILE_LOCK_MIN_PIN_LENGTH &&
    pin.length <= PROFILE_LOCK_MAX_PIN_LENGTH &&
    [...pin].every(character => character >= "0" && character <= "9");
}

export function allowsProfileLockDestination(locked: boolean, destination: string): boolean {
  return !locked || PROFILE_LOCK_ALLOWED_DESTINATIONS.has(destination);
}

export function allowsProfileLockActiveProfile(
  locked: boolean,
  target: ProfileLockTarget | null,
  nextProfileName: string | null
): boolean {
  return !locked || (nextProfileName !== null && target?.profileName === nextProfileName);
}

export function allowsProfileLockConnection(
  locked: boolean,
  target: ProfileLockTarget | null,
  nextConnectionProfileId: string | null
): boolean {
  const normalized = nextConnectionProfileId && nextConnectionProfileId.trim().length > 0 ? nextConnectionProfileId : null;
  return !locked || (target !== null && target.connectionProfileId === normalized);
}

/** Session-scoped config remains available; global config writes require the lock owner. */
export function allowsProfileLockRpc(
  locked: boolean,
  method: string,
  params: Readonly<Record<string, unknown>>
): boolean {
  return !locked || method !== "config.set" || String(params.scope ?? "") !== "global";
}

export function allowsProfileLockSlashCommand(locked: boolean, command: string): boolean {
  if (!locked) return true;
  const tokens = command.trim().split(/\s+/);
  const name = (tokens[0] ?? "").toLowerCase();
  if (!SLASH_ALLOWED_WHILE_LOCKED.has(name)) return false;
  return tokens.slice(1).every(token => !GLOBAL_FLAGS.has(token.toLowerCase()));
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value: string | null): Uint8Array | null {
  if (!value) return null;
  try {
    const binary = atob(value);
    return Uint8Array.from(binary, character => character.charCodeAt(0));
  } catch {
    return null;
  }
}

async function derivePinHash(pin: string, salt: Uint8Array): Promise<Uint8Array> {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.subtle) throw new Error("Web Crypto PBKDF2 is unavailable");
  const material = await cryptoApi.subtle.importKey(
    "raw",
    new TextEncoder().encode(pin),
    PROFILE_LOCK_HASH_ALGORITHM,
    false,
    ["deriveBits"]
  );
  const bits = await cryptoApi.subtle.deriveBits(
    { name: PROFILE_LOCK_HASH_ALGORITHM, hash: PROFILE_LOCK_HASH_DIGEST, salt, iterations: PROFILE_LOCK_HASH_ITERATIONS },
    material,
    PROFILE_LOCK_HASH_BITS
  );
  return new Uint8Array(bits);
}

function constantTimeEqual(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left[index]! ^ right[index]!;
  }
  return difference === 0;
}

export async function createProfileLockPolicy(
  target: ProfileLockTarget,
  pin: string
): Promise<ProfileLockPolicy> {
  if (!target.profileName.trim()) throw new TypeError("Profile name is required");
  if (!isValidProfileLockPin(pin)) throw new TypeError("PIN must contain 4 to 8 digits");
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const hash = await derivePinHash(pin, salt);
  return {
    enabled: true,
    target: {
      connectionProfileId: target.connectionProfileId && target.connectionProfileId.trim().length > 0 ? target.connectionProfileId : null,
      ...(target.connectionEndpoint ? { connectionEndpoint: target.connectionEndpoint } : {}),
      profileName: target.profileName
    },
    pinHash: bytesToBase64(hash),
    pinSalt: bytesToBase64(salt),
    failedAttempts: 0,
    lockoutUntilMs: 0
  };
}

/**
 * Verifies a PIN and returns the next policy. The caller must durably save nextPolicy before
 * treating "unlocked" as successful; a failed persistence operation must leave the lock active.
 */
export async function verifyProfileLockPin(
  policy: ProfileLockPolicy,
  pin: string,
  nowMs: number = Date.now()
): Promise<ProfileLockVerification> {
  if (!policy.enabled) {
    return { result: { kind: "unlocked" }, nextPolicy: { ...EMPTY_PROFILE_LOCK_POLICY } };
  }
  const salt = base64ToBytes(policy.pinSalt);
  const expected = base64ToBytes(policy.pinHash);
  if (!policy.target || !salt || !expected || expected.length !== PROFILE_LOCK_HASH_BITS / 8) {
    return { result: { kind: "failed" }, nextPolicy: { ...policy } };
  }
  if (policy.lockoutUntilMs > nowMs) {
    return {
      result: { kind: "cooling-down", retryAtMs: policy.lockoutUntilMs },
      nextPolicy: { ...policy }
    };
  }
  let actual: Uint8Array;
  try {
    actual = await derivePinHash(pin, salt);
  } catch {
    return { result: { kind: "failed" }, nextPolicy: { ...policy } };
  }
  if (constantTimeEqual(expected, actual)) {
    return { result: { kind: "unlocked" }, nextPolicy: { ...EMPTY_PROFILE_LOCK_POLICY } };
  }
  const failures = Math.max(0, policy.failedAttempts) + 1;
  const nextPolicy: ProfileLockPolicy = failures >= PROFILE_LOCK_MAX_ATTEMPTS
    ? { ...policy, failedAttempts: 0, lockoutUntilMs: nowMs + PROFILE_LOCKOUT_MS }
    : { ...policy, failedAttempts: failures, lockoutUntilMs: 0 };
  return {
    result: nextPolicy.lockoutUntilMs > nowMs
      ? { kind: "cooling-down", retryAtMs: nextPolicy.lockoutUntilMs }
      : { kind: "wrong-pin", attemptsLeft: PROFILE_LOCK_MAX_ATTEMPTS - failures },
    nextPolicy
  };
}
